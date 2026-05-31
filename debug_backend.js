const http = require('http');

function makeRequest(method, url, data = null) {
    return new Promise((resolve, reject) => {
        const urlObj = new URL(url);
        const options = {
            hostname: urlObj.hostname,
            port: urlObj.port,
            path: urlObj.pathname,
            method: method,
            headers: {
                'Content-Type': 'application/json'
            }
        };

        const req = http.request(options, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
                try {
                    resolve({ status: res.statusCode, body: JSON.parse(body) });
                } catch (e) {
                    resolve({ status: res.statusCode, body: body });
                }
            });
        });

        req.on('error', reject);
        if (data) req.write(JSON.stringify(data));
        req.end();
    });
}

async function debug() {
    try {
        console.log('创建参数...');
        const params = await makeRequest('POST', 'http://localhost:3000/api/params', {
            droplet_velocity: 10,
            contact_angle: 45,
            droplet_volume: 10,
            surface_tension: 40,
            viscosity: 5
        });
        console.log(' 参数创建:', params.status, params.body);
        
        const paramsId = params.body.id;
        console.log(' paramsId:', paramsId);
        
        console.log('\n保存快照...');
        const snapshot = await makeRequest('POST', 'http://localhost:3000/api/snapshot', {
            params_id: paramsId,
            time: 0.0001,
            spread_diameter: 100,
            droplet_height: 20,
            has_satellite: true,
            spread_factor: 3.5,
            max_spread_diameter: 120,
            equilibrium_diameter: 90,
            dynamic_contact_angle: 55,
            weber_number: 267,
            reynolds_number: 535,
            satellite_count: 4,
            snapshot_data: { test: true }
        });
        console.log(' 快照保存:', snapshot.status, snapshot.body);
        
        console.log('\n查询快照...');
        const getSnap = await makeRequest('GET', `http://localhost:3000/api/snapshots/${paramsId}`);
        console.log(' 快照查询:', getSnap.status, JSON.stringify(getSnap.body, null, 2));
        
    } catch (e) {
        console.error('错误:', e.message);
    }
}

debug();
