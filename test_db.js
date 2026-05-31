const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

async function test() {
    try {
        console.log('初始化SQL.js...');
        const SQL = await initSqlJs();
        console.log('SQL.js 初始化成功');
        
        const db = new SQL.Database();
        console.log('数据库创建成功');
        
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
        console.log('spray_params 表创建成功');
        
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
        console.log('droplet_snapshots 表创建成功');
        
        console.log('查询表信息...');
        const columns = db.exec("PRAGMA table_info(droplet_snapshots)");
        console.log('列信息结果:', JSON.stringify(columns));
        
        if (columns.length > 0) {
            console.log('列名:', columns[0].values.map(c => c[1]));
        }
        
        console.log('\n测试插入参数...');
        const stmt = db.prepare(`
            INSERT INTO spray_params (droplet_velocity, contact_angle, droplet_volume, surface_tension, viscosity)
            VALUES (?, ?, ?, ?, ?)
        `);
        stmt.run([5, 45, 10, 40, 5]);
        stmt.free();
        console.log('参数插入成功');
        
        console.log('测试插入快照...');
        const stmt2 = db.prepare(`
            INSERT INTO droplet_snapshots (params_id, time, spread_diameter, droplet_height, has_satellite,
                spread_factor, max_spread_diameter, equilibrium_diameter,
                dynamic_contact_angle, weber_number, reynolds_number,
                satellite_count, snapshot_data)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        stmt2.run([1, 0.0001, 100, 20, 1, 3.5, 120, 90, 55, 267, 535, 4, '{}']);
        stmt2.free();
        console.log('快照插入成功');
        
        console.log('测试查询...');
        const result = db.exec('SELECT * FROM droplet_snapshots');
        console.log('查询结果:', JSON.stringify(result));
        
        if (result.length > 0) {
            console.log('列数:', result[0].columns.length);
            console.log('列名:', result[0].columns);
            console.log('行数:', result[0].values.length);
            
            const row = result[0].values[0];
            console.log('第一行数据:');
            result[0].columns.forEach((col, i) => {
                console.log(`  ${col}: ${row[i]}`);
            });
        }
        
        const data = db.export();
        const buffer = Buffer.from(data);
        fs.writeFileSync(path.join(__dirname, 'test.db'), buffer);
        console.log('\n数据库已保存到 test.db');
        
        console.log('\n✓ 所有测试通过！');
        
    } catch (e) {
        console.error('错误:', e);
        console.error('堆栈:', e.stack);
    }
}

test();
