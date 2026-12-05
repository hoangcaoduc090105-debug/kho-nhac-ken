// node scripts/build-icons.mjs  (dùng sharp có sẵn trong thư mục App nấu ăn)
import { createRequire } from 'node:module';
const require = createRequire(process.env.HOME + '/Documents/App nấu ăn/package.json');
const sharp = require('sharp');
const svg = 'scripts/icon.svg';
await sharp(svg).resize(192, 192).png().toFile('icons/icon-192.png');
await sharp(svg).resize(512, 512).png().toFile('icons/icon-512.png');
// maskable: Android cắt hình tròn, nên nội dung nằm trong 80% giữa — nền đỏ đã phủ kín nên dùng chung được
await sharp(svg).resize(512, 512).png().toFile('icons/icon-maskable-512.png');
console.log('icons written');
