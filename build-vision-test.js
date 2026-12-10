const fs = require('fs');
const b64 = fs.readFileSync('D:/AIProjects/PS5LM/test-vision.png').toString('base64');
const req = {
  model: 'x',
  messages: [{
    role: 'user',
    content: [
      { type: 'text', text: 'This image has two colored halves. Name the two colors, left then right. Answer with just the two color names.' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,' + b64 } }
    ]
  }],
  max_tokens: 512,
  temperature: 0,
  stream: false
};
fs.writeFileSync('D:/AIProjects/PS5LM/test-vision-request.json', JSON.stringify(req));
console.log('request built, payload bytes:', JSON.stringify(req).length);
