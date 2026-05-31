const { spawn } = require('child_process');
const path = require('path');

const serverProcess = spawn('node', ['server.js'], {
  cwd: __dirname,
  stdio: 'inherit'
});

serverProcess.on('error', (err) => {
  console.error('启动服务器失败:', err);
});

serverProcess.on('exit', (code) => {
  console.log(`服务器退出，代码: ${code}`);
});

console.log('服务器已启动，PID:', serverProcess.pid);
console.log('按 Ctrl+C 停止服务器');
