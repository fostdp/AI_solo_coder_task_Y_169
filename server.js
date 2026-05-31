const express = require('express');
const cors = require('cors');
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static('public'));

let db;

async function initDatabase() {
  const SQL = await initSqlJs();
  const dbPath = path.join(__dirname, 'inkjet.db');
  
  console.log('初始化数据库...');
  
  if (fs.existsSync(dbPath)) {
    console.log('加载已有数据库...');
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
  } else {
    console.log('创建新数据库...');
    db = new SQL.Database();
  }

  console.log('创建表...');
  
  db.run(`
    CREATE TABLE IF NOT EXISTS spray_params (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      droplet_velocity REAL NOT NULL,
      contact_angle REAL NOT NULL,
      droplet_volume REAL NOT NULL,
      surface_tension REAL NOT NULL,
      viscosity REAL NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS droplet_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      params_id INTEGER,
      time REAL NOT NULL,
      spread_diameter REAL NOT NULL,
      droplet_height REAL NOT NULL,
      has_satellite INTEGER NOT NULL,
      spread_factor REAL DEFAULT 0,
      max_spread_diameter REAL DEFAULT 0,
      equilibrium_diameter REAL DEFAULT 0,
      dynamic_contact_angle REAL DEFAULT 0,
      weber_number REAL DEFAULT 0,
      reynolds_number REAL DEFAULT 0,
      satellite_count INTEGER DEFAULT 0,
      snapshot_data TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (params_id) REFERENCES spray_params(id)
    )
  `);

  console.log('数据库初始化完成');

  saveDatabase();
}

function saveDatabase() {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(path.join(__dirname, 'inkjet.db'), buffer);
}

app.post('/api/params', (req, res) => {
  try {
    const { droplet_velocity, contact_angle, droplet_volume, surface_tension, viscosity } = req.body;
    console.log('收到参数保存请求:', req.body);
    
    const stmt = db.prepare(`
      INSERT INTO spray_params (droplet_velocity, contact_angle, droplet_volume, surface_tension, viscosity)
      VALUES (?, ?, ?, ?, ?)
    `);
    
    stmt.run([droplet_velocity, contact_angle, droplet_volume, surface_tension, viscosity]);
    const id = stmt.lastInsertRowid;
    stmt.free();
    
    saveDatabase();
    console.log('参数保存成功, ID:', id);
    
    res.json({ success: true, id });
  } catch (error) {
    console.error('参数保存错误:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/snapshot', (req, res) => {
  try {
    const { params_id, time, spread_diameter, droplet_height, has_satellite,
            spread_factor, max_spread_diameter, equilibrium_diameter,
            dynamic_contact_angle, weber_number, reynolds_number,
            satellite_count, snapshot_data } = req.body;

    console.log('收到快照请求, params_id:', params_id);

    const stmt = db.prepare(`
      INSERT INTO droplet_snapshots (params_id, time, spread_diameter, droplet_height, has_satellite,
        spread_factor, max_spread_diameter, equilibrium_diameter,
        dynamic_contact_angle, weber_number, reynolds_number,
        satellite_count, snapshot_data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run([
      params_id, time, spread_diameter, droplet_height, has_satellite ? 1 : 0,
      spread_factor || 0, max_spread_diameter || 0, equilibrium_diameter || 0,
      dynamic_contact_angle || 0, weber_number || 0, reynolds_number || 0,
      satellite_count || 0, JSON.stringify(snapshot_data)
    ]);
    stmt.free();

    saveDatabase();

    res.json({ success: true });
  } catch (error) {
    console.error('快照保存错误:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/params', (req, res) => {
  try {
    const result = db.exec(`
      SELECT * FROM spray_params ORDER BY created_at DESC LIMIT 50
    `);
    
    const params = result.length > 0 ? result[0].values.map(row => ({
      id: row[0],
      droplet_velocity: row[1],
      contact_angle: row[2],
      droplet_volume: row[3],
      surface_tension: row[4],
      viscosity: row[5],
      created_at: row[6]
    })) : [];
    
    res.json({ success: true, data: params });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/snapshots/:paramsId', (req, res) => {
  try {
    const { paramsId } = req.params;
    const result = db.exec(`
      SELECT * FROM droplet_snapshots WHERE params_id = ? ORDER BY time ASC
    `, [paramsId]);

    const snapshots = result.length > 0 ? result[0].values.map(row => ({
      id: row[0],
      params_id: row[1],
      time: row[2],
      spread_diameter: row[3],
      droplet_height: row[4],
      has_satellite: row[5] === 1,
      spread_factor: row[6],
      max_spread_diameter: row[7],
      equilibrium_diameter: row[8],
      dynamic_contact_angle: row[9],
      weber_number: row[10],
      reynolds_number: row[11],
      satellite_count: row[12],
      snapshot_data: row[13] ? JSON.parse(row[13]) : null,
      created_at: row[14]
    })) : [];

    res.json({ success: true, data: snapshots });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/params/:id', (req, res) => {
  try {
    const { id } = req.params;
    db.run('DELETE FROM droplet_snapshots WHERE params_id = ?', [id]);
    db.run('DELETE FROM spray_params WHERE id = ?', [id]);
    saveDatabase();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', database: db ? 'connected' : 'disconnected' });
});

const BayesianOptimizer = require('./bayesian_optimizer');
const optimizer = new BayesianOptimizer();
let optimizationTasks = [];

app.post('/api/optimization/start', (req, res) => {
  try {
    const { targetParams, maxIterations = 20, exploration = 2.0 } = req.body;
    
    optimizer.reset();
    if (targetParams) {
      Object.assign(optimizer.paramBounds, targetParams);
    }
    
    const taskId = Date.now().toString();
    optimizationTasks.push({
      id: taskId,
      status: 'running',
      iterations: 0,
      maxIterations,
      exploration,
      history: []
    });
    
    const suggestion = optimizer.suggestNextParams(exploration);
    
    res.json({ 
      success: true, 
      taskId, 
      suggestion: suggestion.params,
      acquisition: suggestion.acquisition
    });
  } catch (error) {
    console.error('优化启动错误:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/optimization/evaluate', (req, res) => {
  try {
    const { taskId, params, result } = req.body;
    
    const task = optimizationTasks.find(t => t.id === taskId);
    if (!task) {
      return res.status(404).json({ success: false, error: '任务不存在' });
    }
    
    const score = optimizer.objectiveFunction(params, result);
    optimizer.addSample(params, score);
    
    task.iterations++;
    task.history.push({ params, score, result });
    
    if (task.iterations >= task.maxIterations) {
      task.status = 'completed';
      res.json({
        success: true,
        status: 'completed',
        bestParams: optimizer.bestParams,
        bestScore: optimizer.bestScore,
        history: optimizer.getOptimizationHistory()
      });
    } else {
      const suggestion = optimizer.suggestNextParams(task.exploration);
      res.json({
        success: true,
        status: 'running',
        iteration: task.iterations,
        maxIterations: task.maxIterations,
        nextParams: suggestion.params,
        acquisition: suggestion.acquisition,
        currentBest: {
          params: optimizer.bestParams,
          score: optimizer.bestScore
        }
      });
    }
  } catch (error) {
    console.error('评估错误:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/optimization/status/:taskId', (req, res) => {
  try {
    const { taskId } = req.params;
    const task = optimizationTasks.find(t => t.id === taskId);
    
    if (!task) {
      return res.status(404).json({ success: false, error: '任务不存在' });
    }
    
    res.json({
      success: true,
      task,
      optimizerState: optimizer.getOptimizationHistory()
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/optimization/history', (req, res) => {
  try {
    res.json({
      success: true,
      tasks: optimizationTasks,
      globalBest: {
        params: optimizer.bestParams,
        score: optimizer.bestScore
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/optimization/stop', (req, res) => {
  try {
    const { taskId } = req.body;
    const task = optimizationTasks.find(t => t.id === taskId);
    
    if (task) {
      task.status = 'stopped';
    }
    
    res.json({ 
      success: true, 
      bestParams: optimizer.bestParams,
      bestScore: optimizer.bestScore 
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/optimization/reset', (req, res) => {
  try {
    optimizer.reset();
    optimizationTasks = [];
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

initDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`========================================`);
    console.log(`服务器运行在 http://localhost:${PORT}`);
    console.log(`健康检查: http://localhost:${PORT}/api/health`);
    console.log(`========================================`);
  });
}).catch(err => {
  console.error('数据库初始化失败:', err);
  process.exit(1);
});

process.on('SIGINT', () => {
  console.log('\n正在关闭服务器...');
  process.exit(0);
});
