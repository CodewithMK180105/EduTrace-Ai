const { ImageKit, toFile } = require('@imagekit/nodejs');
const axios = require('axios');

function credentials() {
  const endpoint = process.env.EDUTRACE_IMAGEKIT_URL_ENDPOINT?.trim().replace(/\/+$/, '');
  const privateKey = process.env.EDUTRACE_IMAGEKIT_PRIVATE_KEY?.trim();
  if (!privateKey || !/^https:\/\/ik\.imagekit\.io\/[a-zA-Z0-9_-]+$/.test(endpoint)) {
    throw new Error('Missing or invalid ImageKit configuration');
  }
  const client = new ImageKit({ privateKey, baseURL: 'https://api.imagekit.io',
    timeout: 30000, maxRetries: 0, logLevel: 'off' });
  return { client, endpoint };
}

exports.upload = async (id, data) => {
  const { client } = credentials();
  const name = id + '.pdf';
  const result = await client.files.upload({
    file: await toFile(data, name, { type: 'application/pdf' }),
    fileName: name, folder: '/edutrace/materials', isPrivateFile: true,
    responseFields: ['isPrivateFile'], useUniqueFileName: true
  });
  if (!result.fileId || !result.filePath || result.isPrivateFile !== true) {
    if (result.fileId) await client.files.delete(result.fileId);
    throw new Error('ImageKit did not confirm private file storage');
  }
  return { fileId: result.fileId, filePath: result.filePath };
};

exports.download = async filePath => {
  const { client, endpoint } = credentials();
  if (!/^\/edutrace\/materials\/[\w.-]+\.pdf$/i.test(filePath)) throw new Error('Invalid file path');
  const url = client.helper.buildSrc({ urlEndpoint: endpoint, src: filePath, signed: true, expiresIn: 60 });
  const { data } = await axios.get(url, {
    responseType: 'arraybuffer', timeout: 30000, maxRedirects: 0, maxContentLength: 8 * 1024 * 1024
  });
  if (data.subarray(0, 5).toString() !== '%PDF-') throw new Error('Invalid document response');
  return data;
};

exports.remove = async fileId => {
  const { client } = credentials();
  try { await client.files.delete(fileId); }
  catch (error) { if (error.status !== 404) throw error; }
};
