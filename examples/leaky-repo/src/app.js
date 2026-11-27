const path = require('path');

// 故意写死的绝对路径
const dataDir = 'C:\\Users\\demo\\data';
const cacheDir = '/Users/demo/.cache';

// 故意放进来的假密钥（不是真实凭证）
const apiKey = 'sk-demo1234567890abcdefghijklmn';

const output = path.join(dataDir, 'report.json');

module.exports = { dataDir, cacheDir, apiKey, output };
