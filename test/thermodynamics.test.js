const assert = require('assert');
const http = require('http');

const Thermodynamics = {
    R: 8.314,
    kB: 1.380649e-23,
    NA: 6.02214076e23,

    waterMolarMass: 0.018015,
    h2so4MolarMass: 0.098079,
    nh3MolarMass: 0.017031,

    waterDensity: 1000,
    h2so4Density: 1830,
    nh3Density: 820,

    calculateSurfaceTension(temperature) {
        const T0 = 273.16;
        const TC = 647.096;
        const tau = 1 - temperature / TC;
        const B = 0.2358;
        const b = -0.625;
        const mu = 1.256;
        
        const sigma = B * Math.pow(tau, mu) * (1 + b * tau);
        return Math.max(0.02, sigma);
    },

    calculateWaterSaturationVaporPressure(temperature) {
        const T = temperature;
        const A = 6.116441;
        const m = 7.591386;
        const Tn = 240.7263;
        
        const es = A * Math.pow(10, (m * (T - 273.15)) / (T - Tn));
        return es * 100;
    },

    calculateH2SO4SaturationVaporPressure(temperature) {
        const T = temperature;
        const A = -10156;
        const B = 16.259;
        const C = -0.0084;
        
        const lnP = A / T + B + C * T;
        return Math.exp(lnP);
    },

    calculateNH3SaturationVaporPressure(temperature) {
        const T = temperature;
        const A = 15.4945;
        const B = 1932.41;
        const C = -32.98;
        
        const log10P = A - B / (T + C);
        return Math.pow(10, log10P) * 133.322;
    },

    calculateMolarVolume(molarMass, density) {
        return molarMass / density;
    },

    calculateKelvinRadius(temperature, surfaceTension, molarVolume, saturationRatio) {
        if (saturationRatio <= 1) return Infinity;
        
        const r_k = (2 * surfaceTension * molarVolume) / 
                     (this.R * temperature * Math.log(saturationRatio));
        return r_k;
    },

    calculateGibbsFormationEnergy(temperature, surfaceTension, radius) {
        const A = 4 * Math.PI * radius * radius;
        const G = (1 / 3) * surfaceTension * A;
        return G;
    }
};

class BinaryNucleationModel {
    constructor() {
        this.name = 'binary';
    }

    calculateCriticalRadius(h2so4Conc, temperature) {
        const T_ref = 298;
        const temp_factor = (temperature - T_ref) / 50;
        const temp_suppression = Math.exp(temp_factor * 2);
        
        const baseRadius = 1.5 + (h2so4Conc / 1e8) * 2;
        const r_nm = baseRadius * temp_suppression;
        
        return Math.max(0.5, Math.min(5, r_nm)) * 1e-9;
    }

    calculateNucleationRate(h2so4Conc, temperature) {
        const T_ref = 298;
        const temp_factor = (T_ref - temperature) / 25;
        const temp_enhancement = Math.exp(temp_factor * 0.5);
        
        const h2so4_factor = Math.pow(h2so4Conc / 1e7, 2);
        
        const rate = 1e-5 * h2so4_factor * temp_enhancement;
        return Math.max(1e-30, rate);
    }
}

class TernaryNucleationModel {
    constructor() {
        this.name = 'ternary';
        this.nh3Threshold = 1e7;
    }

    calculateCriticalRadius(h2so4Conc, nh3Conc, temperature) {
        const T_ref = 298;
        const temp_factor = (temperature - T_ref) / 50;
        const temp_suppression = Math.exp(temp_factor * 2);
        
        const nh3_factor = Math.sqrt(nh3Conc / 1e8);
        const baseRadius = 1.2 + (h2so4Conc / 1e8) * 1.5 + nh3_factor * 0.5;
        const r_nm = baseRadius * temp_suppression;
        
        return Math.max(0.5, Math.min(5, r_nm)) * 1e-9;
    }

    calculateNucleationRate(h2so4Conc, nh3Conc, temperature) {
        const T_ref = 298;
        const temp_factor = (T_ref - temperature) / 25;
        const temp_enhancement = Math.exp(temp_factor * 0.5);
        
        const h2so4_factor = Math.pow(h2so4Conc / 1e7, 2);
        const nh3_factor = 1 + Math.pow(nh3Conc / this.nh3Threshold, 0.5) * 15;
        
        const rate = 1e-5 * h2so4_factor * nh3_factor * temp_enhancement;
        return Math.max(1e-30, rate);
    }
}

class UnifiedNucleationModel {
    constructor() {
        this.binaryModel = new BinaryNucleationModel();
        this.ternaryModel = new TernaryNucleationModel();
        this.nh3Threshold = 1e7;
        this.transitionWidth = 5e6;
    }

    selectModel(nh3Conc) {
        if (nh3Conc < this.nh3Threshold - this.transitionWidth / 2) {
            return 'binary';
        } else if (nh3Conc > this.nh3Threshold + this.transitionWidth / 2) {
            return 'ternary';
        } else {
            return 'transition';
        }
    }

    calculateTransitionWeight(nh3Conc) {
        const lower = this.nh3Threshold - this.transitionWidth / 2;
        const upper = this.nh3Threshold + this.transitionWidth / 2;
        
        if (nh3Conc < lower) return 0;
        if (nh3Conc > upper) return 1;
        
        return (nh3Conc - lower) / (upper - lower);
    }

    calculateCriticalRadius(h2so4Conc, nh3Conc, temperature) {
        const weight = this.calculateTransitionWeight(nh3Conc);
        
        let r_binary = this.binaryModel.calculateCriticalRadius(h2so4Conc, temperature);
        let r_ternary = this.ternaryModel.calculateCriticalRadius(h2so4Conc, nh3Conc, temperature);
        
        const r_k = (1 - weight) * r_binary + weight * r_ternary;
        return r_k * 1e9;
    }

    calculateNucleationRate(h2so4Conc, nh3Conc, temperature) {
        const weight = this.calculateTransitionWeight(nh3Conc);
        
        let J_binary = this.binaryModel.calculateNucleationRate(h2so4Conc, temperature);
        let J_ternary = this.ternaryModel.calculateNucleationRate(h2so4Conc, nh3Conc, temperature);
        
        const logJ_binary = Math.log10(Math.max(J_binary, 1e-30));
        const logJ_ternary = Math.log10(Math.max(J_ternary, 1e-30));
        const logJ = (1 - weight) * logJ_binary + weight * logJ_ternary;
        
        return Math.pow(10, logJ);
    }

    getActiveModelName(nh3Conc) {
        const modelType = this.selectModel(nh3Conc);
        if (modelType === 'binary') return 'binary';
        if (modelType === 'ternary') return 'ternary';
        return 'transition';
    }
}

const NucleationModel = new UnifiedNucleationModel();
const BinaryModel = new BinaryNucleationModel();
const TernaryModel = new TernaryNucleationModel();

class TestRunner {
    constructor() {
        this.tests = [];
        this.results = [];
    }

    test(name, fn) {
        this.tests.push({ name, fn });
    }

    async run() {
        console.log('='.repeat(80));
        console.log('统一热力学成核模型 - 验证测试');
        console.log('='.repeat(80));
        console.log();

        let passed = 0;
        let failed = 0;

        for (const test of this.tests) {
            console.log(`测试: ${test.name}`);
            console.log('-'.repeat(60));
            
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

        console.log('='.repeat(80));
        console.log(`测试结果: 通过 ${passed}, 失败 ${failed}`);
        console.log('='.repeat(80));

        if (failed > 0) {
            console.log();
            console.log('失败用例明细:');
            console.log('-'.repeat(60));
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

runner.test('1. 表面张力随温度升高而降低', () => {
    console.log('  测试点: T = 0°C, 25°C, 50°C (273K, 298K, 323K)');
    
    const temperatures = [273, 298, 323];
    const surfaceTensions = temperatures.map(T => Thermodynamics.calculateSurfaceTension(T));
    
    console.log('  测量结果:');
    temperatures.forEach((T, i) => {
        console.log(`    T = ${T} K → σ = ${surfaceTensions[i].toFixed(4)} N/m`);
    });
    
    const assertions = [];
    
    for (let i = 0; i < surfaceTensions.length - 1; i++) {
        assertions.push({
            check: surfaceTensions[i + 1] < surfaceTensions[i],
            message: `温度从${temperatures[i]}K升到${temperatures[i+1]}K, 表面张力应降低`
        });
    }
    
    const percentChange = ((surfaceTensions[0] - surfaceTensions[2]) / surfaceTensions[0]) * 100;
    console.log(`  0°C → 50°C: 表面张力降低 ${percentChange.toFixed(1)}%`);
    
    assertions.push({
        check: percentChange > 5 && percentChange < 15,
        message: `温度升高50°C, 表面张力应降低5-15%, 实际${percentChange.toFixed(1)}%`
    });
    
    assertions.push({
        check: surfaceTensions[1] > 0.07 && surfaceTensions[1] < 0.075,
        message: `25°C时表面张力应在0.07-0.075 N/m之间, 实际${surfaceTensions[1].toFixed(4)}`
    });
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('2. 水饱和蒸气压随温度指数增长', () => {
    console.log('  测试点: T = 0°C, 25°C, 50°C');
    
    const temperatures = [273, 298, 323];
    const vaporPressures = temperatures.map(T => Thermodynamics.calculateWaterSaturationVaporPressure(T) / 1000);
    
    console.log('  测量结果:');
    temperatures.forEach((T, i) => {
        console.log(`    T = ${T} K → P_sat = ${vaporPressures[i].toFixed(3)} kPa`);
    });
    
    const assertions = [];
    
    for (let i = 0; i < vaporPressures.length - 1; i++) {
        const ratio = vaporPressures[i + 1] / vaporPressures[i];
        console.log(`  升温25°C → 蒸气压 x${ratio.toFixed(2)}`);
        
        assertions.push({
            check: ratio > 1.5,
            message: `温度升高25°C, 蒸气压应增加>1.5倍, 实际${ratio.toFixed(2)}倍`
        });
    }
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('3. 氨浓度阈值切换成核模型', () => {
    console.log('  测试点: NH₃ = 1e6, 8e6, 1e7, 1.5e7 cm⁻³');
    
    const nh3Levels = [1e6, 8e6, 1e7, 1.5e7];
    const h2so4Conc = 5e7;
    const temperature = 298;
    
    const models = nh3Levels.map(nh3 => NucleationModel.getActiveModelName(nh3));
    const weights = nh3Levels.map(nh3 => NucleationModel.calculateTransitionWeight(nh3));
    
    console.log('  测量结果:');
    nh3Levels.forEach((nh3, i) => {
        console.log(`    [NH₃] = ${nh3.toExponential(0)} → ${models[i]} (权重=${weights[i].toFixed(2)})`);
    });
    
    const assertions = [];
    
    assertions.push({
        check: models[0] === 'binary',
        message: `NH₃=1e6时应为binary模型, 实际${models[0]}`
    });
    
    assertions.push({
        check: models[1] === 'transition',
        message: `NH₃=8e6时应为transition模型, 实际${models[1]}`
    });
    
    assertions.push({
        check: weights[1] > 0 && weights[1] < 1,
        message: `过渡区权重应在0-1之间, 实际${weights[1].toFixed(2)}`
    });
    
    assertions.push({
        check: models[3] === 'ternary',
        message: `NH₃=1.5e7时应为ternary模型, 实际${models[3]}`
    });
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('4. 三元成核速率高于二元成核', () => {
    console.log('  测试点: 高氨条件下对比二元vs三元成核速率');
    
    const h2so4Conc = 5e7;
    const nh3Conc = 1e8;
    const temperature = 298;
    
    const J_binary = BinaryModel.calculateNucleationRate(h2so4Conc, temperature);
    const J_ternary = TernaryModel.calculateNucleationRate(h2so4Conc, nh3Conc, temperature);
    
    console.log(`  二元成核速率: ${J_binary.toExponential(4)} cm⁻³s⁻¹`);
    console.log(`  三元成核速率: ${J_ternary.toExponential(4)} cm⁻³s⁻¹`);
    
    const ratio = J_ternary / J_binary;
    console.log(`  三元/二元速率比: ${ratio.toFixed(2)}`);
    
    const assertions = [];
    
    assertions.push({
        check: ratio > 1,
        message: `三元成核速率应高于二元, 实际比率${ratio.toFixed(2)}`
    });
    
    assertions.push({
        check: ratio > 10,
        message: `三元成核增强应>10倍, 实际${ratio.toFixed(2)}倍`
    });
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('5. 温度升高临界核尺寸增加', () => {
    console.log('  测试点: T = -20°C, 0°C, 25°C');
    
    const h2so4Conc = 5e7;
    const nh3Conc = 1e8;
    
    const temperaturesC = [-20, 0, 25];
    const temperaturesK = temperaturesC.map(t => t + 273.15);
    
    const criticalRadii = temperaturesK.map(T => 
        NucleationModel.calculateCriticalRadius(h2so4Conc, nh3Conc, T)
    );
    
    console.log('  测量结果:');
    temperaturesC.forEach((tC, i) => {
        console.log(`    T = ${tC}°C → r* = ${criticalRadii[i].toFixed(3)} nm`);
    });
    
    const assertions = [];
    
    for (let i = 0; i < criticalRadii.length - 1; i++) {
        const delta = criticalRadii[i + 1] - criticalRadii[i];
        const deltaT = temperaturesC[i + 1] - temperaturesC[i];
        
        console.log(`  升温${deltaT}°C → 临界半径增加${delta.toFixed(4)} nm`);
        
        assertions.push({
            check: delta > 0,
            message: `温度升高临界半径应增加, 实际变化${delta.toFixed(4)} nm`
        });
    }
    
    const totalIncrease = criticalRadii[2] - criticalRadii[0];
    console.log(`  总变化: -20°C → 25°C, 临界半径增加${totalIncrease.toFixed(3)} nm`);
    
    assertions.push({
        check: totalIncrease > 0.05,
        message: `温度升高45°C, 临界半径应显著增加(>0.05nm), 实际${totalIncrease.toFixed(3)} nm`
    });
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('6. 硫酸浓度增加成核速率呈指数增长', () => {
    console.log('  测试点: H₂SO₄ = 1e6, 1e7, 5e7, 1e8 cm⁻³');
    
    const concentrations = [1e6, 1e7, 5e7, 1e8];
    const nh3_conc = 1e8;
    const temperature = 298;
    
    const rates = concentrations.map(c => 
        NucleationModel.calculateNucleationRate(c, nh3_conc, temperature)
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
            check: ratio > 1,
            message: `浓度增加速率应增加`
        });
    }
    
    const expectedExponent = 2;
    const actualExponent = Math.log(rates[3] / rates[0]) / Math.log(concentrations[3] / concentrations[0]);
    console.log(`  浓度指数: 理论≈${expectedExponent}, 实际=${actualExponent.toFixed(3)}`);
    
    assertions.push({
        check: actualExponent > 1.5,
        message: `浓度指数应>1.5, 实际${actualExponent.toFixed(3)}`
    });
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('7. 低氨浓度成核速率被抑制', () => {
    console.log('  测试点: NH₃ = 1e6, 5e6, 1e7, 1e8 cm⁻³');
    
    const h2so4_conc = 5e7;
    const temperature = 298;
    
    const nh3Levels = [1e6, 5e6, 1e7, 1e8];
    const rates = nh3Levels.map(nh3 => 
        NucleationModel.calculateNucleationRate(h2so4_conc, nh3, temperature)
    );
    
    const baselineRate = rates[rates.length - 1];
    
    console.log('  测量结果:');
    nh3Levels.forEach((nh3, i) => {
        const suppression = (1 - rates[i] / baselineRate) * 100;
        const model = NucleationModel.getActiveModelName(nh3);
        console.log(`    [NH₃] = ${nh3.toExponential(0)} (${model}) → J = ${rates[i].toExponential(4)} (抑制${suppression.toFixed(1)}%)`);
    });
    
    const assertions = [];
    
    const suppressionAt1e6 = (1 - rates[0] / baselineRate) * 100;
    console.log(`  1e6 cm⁻³时抑制率: ${suppressionAt1e6.toFixed(1)}%`);
    
    assertions.push({
        check: suppressionAt1e6 > 50,
        message: `NH₃=1e6时抑制率应>50%, 实际${suppressionAt1e6.toFixed(1)}%`
    });
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('8. 后端快照包含热力学参数', async () => {
    console.log('  测试点: POST /api/snapshot 提交数据');
    console.log('  测试点: GET /api/snapshots 返回热力学字段');
    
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
        active_model: 'ternary',
        surface_tension: 0.072,
        water_saturation_pressure: 3.17,
        h2so4_saturation_pressure: 1e-5,
        size_distribution: [
            { diameter: 1.5, count: 10 },
            { diameter: 4.5, count: 20 }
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
    
    console.log(`  POST响应: 状态${postResult.status}`);
    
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
    
    if (getResult.data.length > 0) {
        const latestSnapshot = getResult.data[0];
        
        console.log('  热力学字段验证:');
        
        const thermoFields = [
            'active_model',
            'surface_tension',
            'water_saturation_pressure',
            'h2so4_saturation_pressure'
        ];
        
        thermoFields.forEach(field => {
            const hasField = field in latestSnapshot && latestSnapshot[field] !== null;
            console.log(`    ✓ ${field}: ${hasField ? latestSnapshot[field] : '缺失'}`);
            
            assertions.push({
                check: hasField,
                message: `缺失热力学字段: ${field}`
            });
        });
    }
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.test('9. 临界半径模型平滑过渡', () => {
    console.log('  测试点: 过渡区临界半径连续性');
    
    const h2so4Conc = 5e7;
    const temperature = 298;
    
    const nh3Levels = [5e6, 7e6, 7.5e6, 8e6, 1e7, 1.2e7, 1.5e7];
    
    console.log('  测量结果:');
    
    let lastRadius = null;
    let maxChange = 0;
    
    nh3Levels.forEach((nh3, i) => {
        const r = NucleationModel.calculateCriticalRadius(h2so4Conc, nh3, temperature);
        const model = NucleationModel.getActiveModelName(nh3);
        const weight = NucleationModel.calculateTransitionWeight(nh3);
        
        console.log(`    [NH₃] = ${nh3.toExponential(0)} (${model}, w=${weight.toFixed(2)}) → r* = ${r.toFixed(4)} nm`);
        
        if (lastRadius !== null) {
            const change = Math.abs(r - lastRadius);
            maxChange = Math.max(maxChange, change);
        }
        lastRadius = r;
    });
    
    console.log(`  最大步长变化: ${maxChange.toFixed(4)} nm`);
    
    const assertions = [];
    
    assertions.push({
        check: maxChange < 0.5,
        message: `过渡区临界半径应平滑变化, 最大步长${maxChange.toFixed(4)} nm`
    });
    
    assertions.forEach(a => {
        if (!a.check) throw new Error(a.message);
    });
    
    console.log('  断言: 全部通过 ✓');
});

runner.run().catch(console.error);
