const { AppError } = require('../utils/response');

function validate(schemas = {}) {
  return function validationMiddleware(req, res, next) {
    const errors = [];
    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const { error, value } = schemas[part].validate(req[part], {
        abortEarly: false,
        stripUnknown: true,
        convert: true,
      });
      if (error) {
        for (const d of error.details) {
          errors.push({ field: d.path.join('.'), location: part, message: d.message.replace(/"/g, '') });
        }
      } else {
        req[part] = value;
      }
    }
    if (errors.length > 0) return next(new AppError('Validation failed', 400, errors));
    return next();
  };
}

module.exports = validate;
