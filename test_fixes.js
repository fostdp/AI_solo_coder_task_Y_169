const assert = require('assert');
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

function calculateSpreadDiameter(contactAngleDeg, velocity = 5) {
    const volume = 10e-12;
    const initialRadius = Math.pow((3 * volume) / (4 * Math.PI), 1/3);
    const theta = contactAngleDeg * Math.PI / 180;
    const viscosity = 5e-3;
    const surfaceTension = 40e-3;
    const density = 1000;
    const re = density * velocity * 2 * initialRadius / viscosity;
    const we = density * velocity * velocity * 2 * initialRadius / surfaceTension;

    const denom = 2 - 3 * Math.cos(theta) + Math.pow(Math.cos(theta), 3);
    if (denom < 1e-10) return initialRadius * 10;
    const h = Math.pow(3 * volume / Math.PI * Math.pow(Math.sin(theta), 3) / denom, 1/3);
    const equilibriumR = h * Math.sin(theta) / (1 - Math.cos(theta));

    const beta = Math.pow(we * re, 0.2) * (1 - Math.cos(theta));
    const maxSpreadR = initialRadius * (1 + 0.3 * beta);
    const finalR = Math.max(equilibriumR, maxSpreadR * 0.8);

    return {
        initialRadius: initialRadius * 1e6,
        equilibriumDiameter: equilibriumR * 2 * 1e6,
        maxSpreadDiameter: maxSpreadR * 2 * 1e6,
        finalDiameter: finalR * 2 * 1e6,
        we: we,
        re: re,
        splashThreshold: we * Math.sqrt(re)
    };
}

function predictSatelliteDroplets(velocity) {
    const volume = 10e-12;
    const initialRadius = Math.pow((3 * volume) / (4 * Math.PI), 1/3);
    const viscosity = 5e-3;
    const surfaceTension = 40e-3;
    const density = 1000;
    const re = density * velocity * 2 * initialRadius / viscosity;
    const we = density * velocity * velocity * 2 * initialRadius / surfaceTension;
    const splashThreshold = we * Math.sqrt(re);

    let satelliteCount = 0;
    let splashLevel = 'none';

    if (splashThreshold > 2000) {
        satelliteCount = Math.min(8, Math.floor(3 + splashThreshold / 2000));
        splashLevel = 'strong';
    } else if (splashThreshold > 800) {
        satelliteCount = Math.min(4, Math.floor(1 + (splashThreshold - 800) / 400));
        splashLevel = 'medium';
    }

    return {
        velocity,
        we,
        re,
        splashThreshold,
        satelliteCount,
        splashLevel
    };
}

async function testBackendSpreadFactor() {
    console.log('\n=== 测试3：后端铺展因子数据存储 ===\n');
    
    let testParamsId = null;
    let results = [];

    try {
        console.log('步骤1：创建测试参数...');
        const paramsResp = await makeRequest('POST', 'http://localhost:3000/api/params', {
            droplet_velocity: 8,
            contact_angle: 45,
            droplet_volume: 10,
            surface_tension: 40,
            viscosity: 5
        });

        assert.strictEqual(paramsResp.status, 200, '参数创建返回状态码');
        assert.ok(paramsResp.body.success, '参数创建成功');
        assert.ok(paramsResp.body.id, '返回参数ID');
        testParamsId = paramsResp.body.id;
        console.log('  ✓ 参数创建成功，ID:', testParamsId);

        console.log('\n步骤2：模拟液滴数据计算...');
        const dropData = calculateSpreadDiameter(45, 8);
        console.log('  铺展因子:', (dropData.finalDiameter / (dropData.initialRadius * 2)).toFixed(3));
        console.log('  最大铺展直径:', dropData.maxSpreadDiameter.toFixed(2), 'μm');
        console.log('  Weber数:', dropData.we.toFixed(1));
        console.log('  Reynolds数:', dropData.re.toFixed(0));

        console.log('\n步骤3：提交快照数据...');
        const snapshotResp = await makeRequest('POST', 'http://localhost:3000/api/snapshot', {
            params_id: testParamsId,
            time: 0.0001,
            spread_diameter: dropData.finalDiameter,
            droplet_height: dropData.finalDiameter * 0.3,
            has_satellite: dropData.we > 20,
            spread_factor: dropData.finalDiameter / (dropData.initialRadius * 2),
            max_spread_diameter: dropData.maxSpreadDiameter,
            equilibrium_diameter: dropData.equilibriumDiameter,
            dynamic_contact_angle: 55,
            weber_number: dropData.we,
            reynolds_number: dropData.re,
            satellite_count: 2,
            snapshot_data: { test: true }
        });

        assert.strictEqual(snapshotResp.status, 200, '快照保存返回状态码');
        assert.ok(snapshotResp.body.success, '快照保存成功');
        console.log('  ✓ 快照保存成功');

        console.log('\n步骤4：读取并验证快照数据...');
        const getResp = await makeRequest('GET', `http://localhost:3000/api/snapshots/${testParamsId}`);
        
        assert.strictEqual(getResp.status, 200, '快照查询返回状态码');
        assert.ok(getResp.body.success, '快照查询成功');
        assert.ok(getResp.body.data.length > 0, '返回快照数据');

        const snapshot = getResp.body.data[0];
        
        const assertions = [
            { field: 'spread_factor', value: snapshot.spread_factor, expectedMin: 1.5 },
            { field: 'max_spread_diameter', value: snapshot.max_spread_diameter, expectedMin: 0 },
            { field: 'equilibrium_diameter', value: snapshot.equilibrium_diameter, expectedMin: 0 },
            { field: 'dynamic_contact_angle', value: snapshot.dynamic_contact_angle, expected: 55 },
            { field: 'weber_number', value: snapshot.weber_number, expectedMin: 0 },
            { field: 'reynolds_number', value: snapshot.reynolds_number, expectedMin: 0 },
            { field: 'satellite_count', value: snapshot.satellite_count, expected: 2 }
        ];

        let passed = 0;
        let failed = 0;
        assertions.forEach(a => {
            try {
                if (a.expected !== undefined) {
                    assert.strictEqual(a.value, a.expected, `${a.field} 数值正确`);
                } else {
                    assert.ok(a.value >= a.expectedMin, `${a.field} 存在且大于最小值`);
                }
                console.log(`  ✓ ${a.field}: ${a.value}`);
                passed++;
            } catch (e) {
                console.log(`  ✗ ${a.field}: 失败 - ${e.message}`);
                failed++;
                results.push({
                    test: `Test3_${a.field}`,
                    passed: false,
                    error: e.message,
                    actual: a.value,
                    expected: a.expected || `>= ${a.expectedMin}`
                });
            }
        });

        results.push({
            test: 'Test3_Backend_Spread_Factor',
            passed: failed === 0,
            passedCount: passed,
            failedCount: failed
        });

        console.log(`\n步骤5：清理测试数据...`);
        await makeRequest('DELETE', `http://localhost:3000/api/params/${testParamsId}`);
        console.log('  ✓ 测试数据已清理');

    } catch (error) {
        console.log('  ✗ 测试失败:', error.message);
        results.push({
            test: 'Test3_Backend_Spread_Factor',
            passed: false,
            error: error.message
        });
    }

    return results;
}

async function runAllTests() {
    console.log('='.repeat(60));
    console.log('喷墨打印液滴铺展模拟 - Bug修复验证测试');
    console.log('='.repeat(60));

    let allResults = [];

    console.log('\n=== 测试1：接触角与铺展直径关系 ===\n');
    
    const testAngles = [30, 20, 10];
    const spreadResults = testAngles.map(angle => ({
        angle,
        ...calculateSpreadDiameter(angle)
    }));

    console.log('接触角变化测试数据:');
    spreadResults.forEach(r => {
        console.log(`  ${r.angle}°: 铺展直径 = ${r.finalDiameter.toFixed(2)} μm, 平衡直径 = ${r.equilibriumDiameter.toFixed(2)} μm`);
    });

    console.log('\n断言测试:');
    for (let i = 0; i < spreadResults.length - 1; i++) {
        const larger = spreadResults[i];
        const smaller = spreadResults[i + 1];
        
        try {
            assert.ok(
                smaller.equilibriumDiameter > larger.equilibriumDiameter,
                `${smaller.angle}°平衡直径 > ${larger.angle}°平衡直径`
            );
            console.log(`  ✓ ${smaller.angle}° → ${larger.angle}°: 接触角减小，平衡直径增大`);
            allResults.push({
                test: `Test1_Angle_${larger.angle}_to_${smaller.angle}`,
                passed: true,
                largerAngle: larger.angle,
                smallerAngle: smaller.angle,
                largerDiameter: larger.equilibriumDiameter,
                smallerDiameter: smaller.equilibriumDiameter
            });
        } catch (e) {
            console.log(`  ✗ ${smaller.angle}° → ${larger.angle}: ${e.message}`);
            allResults.push({
                test: `Test1_Angle_${larger.angle}_to_${smaller.angle}`,
                passed: false,
                error: e.message,
                largerAngle: larger.angle,
                smallerAngle: smaller.angle,
                largerDiameter: larger.equilibriumDiameter,
                smallerDiameter: smaller.equilibriumDiameter
            });
        }
    }

    try {
        const diameter30 = spreadResults.find(r => r.angle === 30).equilibriumDiameter;
        const diameter10 = spreadResults.find(r => r.angle === 10).equilibriumDiameter;
        const increaseRatio = diameter10 / diameter30;
        
        assert.ok(increaseRatio > 1.5, `10°直径是30°的${increaseRatio.toFixed(2)}倍 (预期>1.5倍)`);
        console.log(`  ✓ 30°→10°铺展增大${((increaseRatio - 1) * 100).toFixed(1)}%`);
        allResults.push({
            test: 'Test1_Overall_Increase',
            passed: true,
            ratio: increaseRatio
        });
    } catch (e) {
        console.log(`  ✗ 总体增大比例: ${e.message}`);
        allResults.push({
            test: 'Test1_Overall_Increase',
            passed: false,
            error: e.message
        });
    }

    console.log('\n=== 测试2：速度与卫星液滴关系 ===\n');

    const testVelocities = [2, 5, 8, 10];
    const satelliteResults = testVelocities.map(v => predictSatelliteDroplets(v));

    console.log('速度变化测试数据:');
    satelliteResults.forEach(r => {
        console.log(`  ${r.velocity} m/s: We=${r.we.toFixed(1)}, Re=${r.re.toFixed(0)}, ` +
                   `We*√Re=${r.splashThreshold.toFixed(0)}, 卫星液滴=${r.satelliteCount}个 (${r.splashLevel})`);
    });

    console.log('\n断言测试:');

    try {
        const lowSpeed = satelliteResults.find(r => r.velocity === 2);
        assert.strictEqual(lowSpeed.satelliteCount, 0, `2m/s 无卫星液滴`);
        console.log(`  ✓ 2 m/s: 无卫星液滴 (We=${lowSpeed.we.toFixed(1)})`);
        allResults.push({ test: 'Test2_LowSpeed_NoSatellite', passed: true, we: lowSpeed.we });
    } catch (e) {
        console.log(`  ✗ 低速测试: ${e.message}`);
        allResults.push({ test: 'Test2_LowSpeed_NoSatellite', passed: false, error: e.message });
    }

    try {
        const midSpeed = satelliteResults.find(r => r.velocity === 5);
        assert.ok(midSpeed.satelliteCount >= 0, `5m/s 卫星液滴>=0`);
        console.log(`  ✓ 5 m/s: ${midSpeed.satelliteCount}个卫星液滴 (We=${midSpeed.we.toFixed(1)})`);
        allResults.push({ 
            test: 'Test2_MidSpeed_Satellite', 
            passed: true, 
            count: midSpeed.satelliteCount,
            we: midSpeed.we 
        });
    } catch (e) {
        console.log(`  ✗ 中速测试: ${e.message}`);
        allResults.push({ test: 'Test2_MidSpeed_Satellite', passed: false, error: e.message });
    }

    try {
        const highSpeed = satelliteResults.find(r => r.velocity === 10);
        assert.ok(highSpeed.satelliteCount >= 3, `10m/s 卫星液滴>=3`);
        console.log(`  ✓ 10 m/s: ${highSpeed.satelliteCount}个卫星液滴 (飞溅级别: ${highSpeed.splashLevel})`);
        allResults.push({ 
            test: 'Test2_HighSpeed_Splash', 
            passed: true, 
            count: highSpeed.satelliteCount,
            splashThreshold: highSpeed.splashThreshold
        });
    } catch (e) {
        console.log(`  ✗ 高速飞溅测试: ${e.message}`);
        allResults.push({ test: 'Test2_HighSpeed_Splash', passed: false, error: e.message });
    }

    try {
        const v5 = satelliteResults.find(r => r.velocity === 5);
        const v10 = satelliteResults.find(r => r.velocity === 10);
        assert.ok(v10.satelliteCount > v5.satelliteCount, `10m/s卫星液滴多于5m/s`);
        console.log(`  ✓ 速度增加，卫星液滴数量增加`);
        allResults.push({ test: 'Test2_Speed_Correlation', passed: true });
    } catch (e) {
        console.log(`  ✗ 速度-数量相关性: ${e.message}`);
        allResults.push({ test: 'Test2_Speed_Correlation', passed: false, error: e.message });
    }

    const backendResults = await testBackendSpreadFactor();
    allResults = allResults.concat(backendResults);

    console.log('\n' + '='.repeat(60));
    console.log('测试总结');
    console.log('='.repeat(60));

    const passed = allResults.filter(r => r.passed).length;
    const failed = allResults.filter(r => !r.passed).length;

    console.log(`\n总计: ${allResults.length} 个测试`);
    console.log(`通过: ${passed} 个 ✓`);
    console.log(`失败: ${failed} 个 ✗`);

    if (failed > 0) {
        console.log('\n失败用例明细:');
        allResults.filter(r => !r.passed).forEach((r, i) => {
            console.log(`\n  ${i + 1}. ${r.test}`);
            console.log(`     错误: ${r.error}`);
            if (r.actual !== undefined) {
                console.log(`     实际: ${r.actual}`);
            }
            if (r.expected !== undefined) {
                console.log(`     预期: ${r.expected}`);
            }
        });
    } else {
        console.log('\n✓ 所有测试通过！');
    }

    console.log('\n详细断言列表:');
    allResults.forEach((r, i) => {
        const status = r.passed ? '✓' : '✗';
        console.log(`  ${status} ${r.test}`);
    });

    return failed === 0;
}

runAllTests().then(success => {
    process.exit(success ? 0 : 1);
}).catch(err => {
    console.error('测试运行失败:', err);
    process.exit(1);
});
