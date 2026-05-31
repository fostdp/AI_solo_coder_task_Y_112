const assert = require('assert');
const http = require('http');

const Physics = {
    kB: 1.380649e-23,
    h2so4_molar_mass: 98.079e-3,
    nh3_molar_mass: 17.031e-3,
    surface_tension: 0.072,
    density: 1770,
    avogadro: 6.02214076e23,

    calculateKelvinRadius(temperature, saturationRatio) {
        const M = this.h2so4_molar_mass;
        const rho = this.density;
        const sigma = this.surface_tension;
        const R = 8.314;
        
        const r_k = (2 * sigma * M) / (R * temperature * rho * Math.log(saturationRatio));
        return r_k * 1e9;
    },

    calculateCriticalRadius(h2so4_conc, nh3_conc, temperature) {
        const T_ref = 298;
        const nh3_enhancement = nh3_conc > 1e7 ? Math.sqrt(nh3_conc / 1e8) : 0.1;
        
        const temp_factor = (temperature - T_ref) / 50;
        const temp_suppression = Math.exp(temp_factor * 2);
        
        const baseSaturation = 1 + (h2so4_conc / 5e6) * nh3_enhancement / temp_suppression * 0.3;
        const saturationRatio = Math.min(100, baseSaturation);
        
        if (saturationRatio <= 1.001) {
            return 5;
        }
        
        const r_k = this.calculateKelvinRadius(temperature, saturationRatio);
        return Math.max(0.5, Math.min(10, r_k));
    },

    calculateNucleationRate(h2so4_conc, nh3_conc, temperature) {
        const T_factor = Math.exp(-10000 / temperature);
        const h2so4_factor = Math.pow(h2so4_conc / 1e7, 2);
        
        const nh3_threshold = 1e7;
        let nh3_factor;
        if (nh3_conc < nh3_threshold) {
            nh3_factor = Math.pow(nh3_conc / nh3_threshold, 2) * 0.01;
        } else {
            nh3_factor = 1 + Math.pow((nh3_conc - nh3_threshold) / 1e8, 0.5) * 2;
        }
        
        const rate = 1e-5 * h2so4_factor * nh3_factor * T_factor;
        return Math.max(0, rate);
    }
};

class TestRunner {
    constructor() {
        this.tests = [];
        this.results = [];
    }

    test(name, fn) {
        this.tests.push({ name, fn });
    }

    async run() {
        console.log('='.repeat(70));
        console.log('大气气溶胶新粒子生成模拟 - 验证测试');
        console.log('='.repeat(70));
        console.log();

        let passed = 0;
        let failed = 0;

        for (const test of this.tests) {
            console.log(`测试: ${test.name}`);
            console.log('-'.repeat(50));
            
            try {
                await test.fn();
                console.log('✓ 通过');
                this.results.push({ name: test.name, status: 'passed' });
                passed++;
            } catch (error) {
                console.log(`✗ 失败: ${error.message}`);
                this.results.push({ name: test.name, status: 'failed', error: error.message });
                failed++;
            }
            console.log();
        }

        console.log('='.repeat(70));
        console.log(`测试结果: 通过 ${passed}, 失败 ${failed}`);
        console.log('='.repeat(70));

        if (failed > 0) {
            console.log();
            console.log('失败用例明细:');
            console.log('-'.repeat(50));
            this.results.filter(r => r.status === 'failed').forEach((r, i) => {
                console.log(`${i + 1}. ${r.name}`);
                console.log(`   错误: ${r.error}`);
            });
            process.exit(1);
        }
    }
}

const runner = new TestRunner();

function round(num, decimals = 4) {
    return Number(num.toFixed(decimals));
}

runner.test('1. 硫酸浓度变化时成核速率呈指数增长', () => {
    console.log('  测试点: H₂SO₄ = 1e5, 1e6, 1e7, 1e8 分子/cm³');
    console.log('  固定条件: NH₃ = 1e8 cm⁻³, T = 298 K');
    
    const concentrations = [1e5, 1e6, 1e7, 1e8];
    const nh3_conc = 1e8;
    const temperature = 298;
    
    const rates = concentrations.map(c => 
        Physics.calculateNucleationRate(c, nh3_conc, temperature)
    );
    
    console.log('  测量结果:');
    concentrations.forEach((c, i) => {
        console.log(`    [H₂SO₄] = ${c.toExponential(0)} → J = ${rates[i].toExponential(4)} cm⁻³s⁻¹`);
    });
    
    const assertions = [];
    
    for (let i = 0; i < rates.length - 1; i++) {
        const ratio = rates[i + 1] / rates[i];
        const concRatio = concentrations[i + 1] / concentrations[i];
        
        console.log(`  浓度x${concRatio} → 速率x${ratio.toFixed(2)}`);
        
        assertions.push({
            check: ratio > 10,
            message: `浓度从${concentrations[i]}到${concentrations[i+1]}, 速率应增加>10倍, 实际${ratio.toFixed(2)}倍`
        });
    }
    
    const expectedExponent = 2;
    const actualExponent = Math.log(rates[3] / rates[0]) / Math.log(concentrations[3] / concentrations[0]);
    console.log(`  浓度指数: 理论=${expectedExponent}, 实际=${actualExponent.toFixed(3)}`);
    
    assertions.push({
        check: Math.abs(actualExponent - expectedExponent) < 0.3,
        message: `浓度指数应接近${expectedExponent}, 实际${actualExponent.toFixed(3)}`
    });
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('2. 温度升高时临界核尺寸增加', () => {
    console.log('  测试点: T = -20°C, 0°C, 25°C (253K, 273K, 298K)');
    console.log('  固定条件: H₂SO₄ = 5e7 cm⁻³, NH₃ = 1e8 cm⁻³');
    
    const h2so4_conc = 5e7;
    const nh3_conc = 1e8;
    
    const temperaturesC = [-20, 0, 25];
    const temperaturesK = temperaturesC.map(t => t + 273.15);
    
    const criticalRadii = temperaturesK.map(t => 
        Physics.calculateCriticalRadius(h2so4_conc, nh3_conc, t)
    );
    
    console.log('  测量结果:');
    temperaturesC.forEach((tC, i) => {
        console.log(`    T = ${tC}°C (${temperaturesK[i].toFixed(0)}K) → r* = ${criticalRadii[i].toFixed(3)} nm`);
    });
    
    const assertions = [];
    
    for (let i = 0; i < criticalRadii.length - 1; i++) {
        const delta = criticalRadii[i + 1] - criticalRadii[i];
        const deltaT = temperaturesC[i + 1] - temperaturesC[i];
        
        console.log(`  升温${deltaT}°C → 临界半径增加${delta.toFixed(4)} nm`);
        
        assertions.push({
            check: delta > 0,
            message: `温度从${temperaturesC[i]}°C升到${temperaturesC[i+1]}°C, 临界半径应增加, 实际变化${delta.toFixed(4)} nm`
        });
    }
    
    const totalIncrease = criticalRadii[2] - criticalRadii[0];
    console.log(`  总变化: -20°C → 25°C, 临界半径增加${totalIncrease.toFixed(3)} nm`);
    
    assertions.push({
        check: totalIncrease > 0.1,
        message: `温度升高45°C, 临界半径应显著增加(>0.1nm), 实际${totalIncrease.toFixed(3)} nm`
    });
    
    const kelvinSlope = (criticalRadii[2] - criticalRadii[0]) / (1/temperaturesK[2] - 1/temperaturesK[0]) * -1;
    console.log(`  Kelvin斜率: ${kelvinSlope.toFixed(2)} nm·K`);
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('3. 后端快照包含总数浓度和几何平均粒径', async () => {
    console.log('  测试点: POST /api/snapshot 提交数据');
    console.log('  测试点: GET /api/snapshots 返回完整字段');
    
    const testData = {
        h2so4_concentration: 5e7,
        nh3_concentration: 1e8,
        temperature: 298,
        critical_radius: 1.5,
        nucleation_rate: 0.01,
        particle_count: 50,
        total_number_concentration: 5e7,
        total_surface_concentration: 123.45,
        total_volume_concentration: 0.0123,
        geometric_mean_diameter: 8.5,
        size_distribution: [
            { diameter: 1.5, count: 10 },
            { diameter: 4.5, count: 20 },
            { diameter: 7.5, count: 15 },
            { diameter: 10.5, count: 5 }
        ]
    };
    
    console.log('  提交测试数据...');
    
    const postResult = await new Promise((resolve, reject) => {
        const options = {
            hostname: 'localhost',
            port: 3003,
            path: '/api/snapshot',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        };
        
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(data) }));
        });
        req.on('error', reject);
        req.write(JSON.stringify(testData));
        req.end();
    });
    
    console.log(`  POST响应: 状态${postResult.status}, ID=${postResult.data.id}`);
    
    const assertions = [];
    assertions.push({
        check: postResult.status === 200,
        message: `快照保存失败, 状态码${postResult.status}`
    });
    
    console.log('  读取历史快照...');
    
    const getResult = await new Promise((resolve, reject) => {
        http.get('http://localhost:3003/api/snapshots', (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(data) }));
        }).on('error', reject);
    });
    
    console.log(`  GET响应: 状态${getResult.status}, 记录数=${getResult.data.length}`);
    
    assertions.push({
        check: getResult.status === 200,
        message: `读取快照失败, 状态码${getResult.status}`
    });
    
    assertions.push({
        check: getResult.data.length > 0,
        message: '快照列表为空'
    });
    
    if (getResult.data.length > 0) {
        const latestSnapshot = getResult.data[0];
        
        console.log('  字段验证:');
        
        const requiredFields = [
            'total_number_concentration',
            'total_surface_concentration',
            'total_volume_concentration',
            'geometric_mean_diameter'
        ];
        
        requiredFields.forEach(field => {
            const hasField = field in latestSnapshot && latestSnapshot[field] !== null;
            console.log(`    ✓ ${field}: ${hasField ? latestSnapshot[field] : '缺失'}`);
            
            assertions.push({
                check: hasField,
                message: `缺失字段: ${field}`
            });
        });
        
        if (latestSnapshot.total_number_concentration) {
            console.log(`    数浓度: ${latestSnapshot.total_number_concentration.toExponential(2)} cm⁻³`);
        }
        if (latestSnapshot.geometric_mean_diameter) {
            console.log(`    几何平均粒径: ${latestSnapshot.geometric_mean_diameter.toFixed(2)} nm`);
        }
    }
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('4. 低氨浓度成核抑制验证', () => {
    console.log('  测试点: NH₃ < 1e7 cm⁻³ 时成核速率被抑制');
    console.log('  固定条件: H₂SO₄ = 5e7 cm⁻³, T = 298 K');
    
    const h2so4_conc = 5e7;
    const temperature = 298;
    
    const nh3Levels = [1e6, 5e6, 1e7, 1e8];
    const rates = nh3Levels.map(nh3 => 
        Physics.calculateNucleationRate(h2so4_conc, nh3, temperature)
    );
    
    const baselineRate = rates[rates.length - 1];
    
    console.log('  测量结果:');
    nh3Levels.forEach((nh3, i) => {
        const suppression = (1 - rates[i] / baselineRate) * 100;
        console.log(`    [NH₃] = ${nh3.toExponential(0)} → J = ${rates[i].toExponential(4)} (抑制${suppression.toFixed(1)}%)`);
    });
    
    const assertions = [];
    
    const suppressionAt1e6 = (1 - rates[0] / baselineRate) * 100;
    console.log(`  1e6 cm⁻³时抑制率: ${suppressionAt1e6.toFixed(1)}%`);
    
    assertions.push({
        check: suppressionAt1e6 > 90,
        message: `NH₃=1e6时抑制率应>90%, 实际${suppressionAt1e6.toFixed(1)}%`
    });
    
    const suppressionAt5e6 = (1 - rates[1] / baselineRate) * 100;
    console.log(`  5e6 cm⁻³时抑制率: ${suppressionAt5e6.toFixed(1)}%`);
    
    assertions.push({
        check: suppressionAt5e6 > 50,
        message: `NH₃=5e6时抑制率应>50%, 实际${suppressionAt5e6.toFixed(1)}%`
    });
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.run().catch(console.error);
