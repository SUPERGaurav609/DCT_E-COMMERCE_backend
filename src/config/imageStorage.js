/**
 * Converts uploaded image file buffer into a Base64 Data URI string
 * so images persist directly in MongoDB without external storage or ephemeral disk loss.
 */
async function storeImage(file) {
  if (!file) return '';
  if (typeof file === 'string') return file;
  if (!file.buffer) return '';

  const mime = file.mimetype || 'image/png';
  return `data:${mime};base64,${file.buffer.toString('base64')}`;
}

module.exports = { storeImage };
