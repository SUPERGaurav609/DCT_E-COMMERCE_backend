const User = require('../models/User');
const Admin = require('../models/Admin');
const OrvexaAdmin = require('../src/models/OrvexaAdmin');
const Notification = require('../models/Notification');
const { getMessaging } = require('../config/firebase');

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/**
 * Converts all data payload values to strings as required by FCM.
 */
function stringifyDataPayload(data = {}, extraType = '') {
  const out = {};
  if (data && typeof data === 'object') {
    for (const [key, val] of Object.entries(data)) {
      if (val !== undefined && val !== null) {
        out[key] = typeof val === 'string' ? val : JSON.stringify(val);
      }
    }
  }
  if (extraType) out.type = String(extraType);
  return out;
}

/**
 * Sends a multicast FCM push to up to 500 tokens per batch and prunes dead tokens.
 */
async function sendPushToTokens(tokens, title, body, data = {}, type = '', TokenOwnerModel = User) {
  const uniqueTokens = [...new Set((tokens || []).map((t) => String(t).trim()).filter(Boolean))];
  if (uniqueTokens.length === 0) {
    return { tokenCount: 0, successCount: 0, failureCount: 0 };
  }

  const messaging = getMessaging();
  if (!messaging) {
    return { tokenCount: uniqueTokens.length, successCount: 0, failureCount: 0 };
  }

  const stringData = stringifyDataPayload(data, type);
  let successCount = 0;
  let failureCount = 0;
  const deadTokens = [];

  for (let i = 0; i < uniqueTokens.length; i += 500) {
    const batch = uniqueTokens.slice(i, i + 500);
    try {
      const response = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: { title, body },
        data: stringData,
        android: {
          priority: 'high',
          notification: {
            channelId: 'orvexa_notifications',
            sound: 'default',
          },
        },
      });

      successCount += response.successCount;
      failureCount += response.failureCount;

      response.responses.forEach((resp, idx) => {
        if (!resp.success && resp.error && INVALID_TOKEN_CODES.has(resp.error.code)) {
          deadTokens.push(batch[idx]);
        }
      });
    } catch (error) {
      console.error(`FCM sendEachForMulticast error: ${error.message}`);
      failureCount += batch.length;
    }
  }

  if (deadTokens.length > 0 && TokenOwnerModel) {
    try {
      await TokenOwnerModel.updateMany(
        { fcmTokens: { $in: deadTokens } },
        { $pull: { fcmTokens: { $in: deadTokens } } }
      );
    } catch (cleanupErr) {
      console.error(`Failed to prune dead FCM tokens: ${cleanupErr.message}`);
    }
  }

  return {
    tokenCount: uniqueTokens.length,
    successCount,
    failureCount,
  };
}

/**
 * Saves an in-app notification for a single user and sends an FCM push to their saved tokens.
 */
async function notifyUser({ userId, title, body, type = 'admin_direct', data = {}, sentBy = null }) {
  try {
    const user = await User.findById(userId).select('fcmTokens');
    if (!user) return null;

    const pushResult = await sendPushToTokens(user.fcmTokens, title, body, data, type, User);

    const doc = await Notification.create({
      recipientType: 'user',
      user: user._id,
      title,
      body,
      type,
      data,
      fcmSent: pushResult.successCount > 0,
      fcmSuccessCount: pushResult.successCount,
      fcmFailureCount: pushResult.failureCount,
      ...(sentBy ? { sentBy } : {}),
    });

    return {
      notification: doc,
      recipientCount: 1,
      ...pushResult,
    };
  } catch (error) {
    console.error(`notifyUser error (${type}): ${error.message}`);
    return null;
  }
}

/**
 * Saves notifications and sends FCM push to specified userIds or all users.
 */
async function notifyUsers({
  userIds = null,
  sendToAll = true,
  title,
  body,
  type = 'admin_broadcast',
  data = {},
  sentBy = null,
}) {
  try {
    const filter =
      Array.isArray(userIds) && userIds.length > 0
        ? { _id: { $in: userIds } }
        : sendToAll
          ? {}
          : { _id: null };

    const users = await User.find(filter).select('_id fcmTokens');
    if (users.length === 0) {
      return { recipientCount: 0, tokenCount: 0, successCount: 0, failureCount: 0 };
    }

    const allTokens = users.flatMap((u) => u.fcmTokens || []);
    const pushResult = await sendPushToTokens(allTokens, title, body, data, type, User);

    const docs = users.map((u) => ({
      recipientType: 'user',
      user: u._id,
      title,
      body,
      type,
      data,
      fcmSent: pushResult.successCount > 0,
      fcmSuccessCount: pushResult.successCount,
      fcmFailureCount: pushResult.failureCount,
      ...(sentBy ? { sentBy } : {}),
    }));

    await Notification.insertMany(docs);

    return {
      recipientCount: users.length,
      ...pushResult,
    };
  } catch (error) {
    console.error(`notifyUsers error (${type}): ${error.message}`);
    return { recipientCount: 0, tokenCount: 0, successCount: 0, failureCount: 0 };
  }
}

/**
 * Saves an in-app notification for all admins (Admin Panel bell/inbox) without sending FCM push.
 */
async function notifyAdminPanel({ title, body, type = 'new_order_admin', data = {} }) {
  try {
    const [legacyAdmins, orvexaAdmins] = await Promise.all([
      Admin.find({}).select('_id').lean(),
      OrvexaAdmin.find({}).select('_id').lean(),
    ]);
    const adminIds = [
      ...new Set([...legacyAdmins, ...orvexaAdmins].map((a) => String(a._id))),
    ];
    if (adminIds.length === 0) return null;

    const docs = adminIds.map((id) => ({
      recipientType: 'admin',
      admin: id,
      title,
      body,
      type,
      data,
      fcmSent: false,
      fcmSuccessCount: 0,
      fcmFailureCount: 0,
    }));

    await Notification.insertMany(docs);
    return { recipientCount: adminIds.length };
  } catch (error) {
    console.error(`notifyAdminPanel error (${type}): ${error.message}`);
    return null;
  }
}

module.exports = {
  sendPushToTokens,
  notifyUser,
  notifyUsers,
  notifyAdminPanel,
};
