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
        
        const es_hPa = A * Math.pow(10, (m * (T - 273.15)) / (T - Tn));
        return es_hPa * 100;
    },

    calculateH2SO4SaturationVaporPressure(temperature) {
        const T_ref = 298;
        const pSat_ref = 1e-4;
        const deltaH = 80000;
        
        const pSat = pSat_ref * Math.exp(deltaH / this.R * (1/T_ref - 1/temperature));
        return pSat;
    },

    calculateNH3SaturationVaporPressure(temperature) {
        const T = temperature;
        const A = 15.4945;
        const B = 1932.41;
        const C = -32.98;
        
        const log10P_mmHg = A - B / (T + C);
        const p_mmHg = Math.pow(10, log10P_mmHg);
        return p_mmHg * 133.322;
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
        const modelType = this.selectModel(nh3Conc);
        const weight = this.calculateTransitionWeight(nh3Conc);
        
        let r_binary = this.binaryModel.calculateCriticalRadius(h2so4Conc, temperature);
        let r_ternary = this.ternaryModel.calculateCriticalRadius(h2so4Conc, nh3Conc, temperature);
        
        const r_k = (1 - weight) * r_binary + weight * r_ternary;
        return r_k * 1e9;
    }

    calculateNucleationRate(h2so4Conc, nh3Conc, temperature) {
        const modelType = this.selectModel(nh3Conc);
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

class ParticleSystem {
    constructor() {
        this.particles = [];
        this.clusters = [];
        this.molecules = [];
        this.h2so4_conc = 5e7;
        this.nh3_conc = 1e8;
        this.temperature = 298;
        this.sizeDistribution = new Array(20).fill(0);
        this.activeModel = 'binary';
    }

    setParameters(h2so4_conc, nh3_conc, temperature) {
        this.h2so4_conc = h2so4_conc;
        this.nh3_conc = nh3_conc;
        this.temperature = temperature;
        this.activeModel = NucleationModel.getActiveModelName(nh3_conc);
    }

    initializeMolecules(count, width, height) {
        this.molecules = [];
        
        const h2so4Count = Math.floor(count * 0.4);
        const nh3Count = Math.floor(count * 0.6);
        
        for (let i = 0; i < h2so4Count; i++) {
            this.molecules.push({
                type: 'h2so4',
                x: Math.random() * width,
                y: Math.random() * height,
                vx: (Math.random() - 0.5) * 2,
                vy: (Math.random() - 0.5) * 2,
                radius: 4
            });
        }
        
        for (let i = 0; i < nh3Count; i++) {
            this.molecules.push({
                type: 'nh3',
                x: Math.random() * width,
                y: Math.random() * height,
                vx: (Math.random() - 0.5) * 2.5,
                vy: (Math.random() - 0.5) * 2.5,
                radius: 3
            });
        }
    }

    update(dt, width, height) {
        this.updateMolecules(dt, width, height);
        this.checkNucleation(width, height);
        this.updateClusters(dt, width, height);
        this.updateParticles(dt, width, height);
        this.checkGrowth();
        this.updateSizeDistribution();
    }

    updateMolecules(dt, width, height) {
        this.molecules.forEach(mol => {
            mol.x += mol.vx * dt * 60;
            mol.y += mol.vy * dt * 60;
            
            if (mol.x < 0 || mol.x > width) {
                mol.vx *= -1;
                mol.x = Math.max(0, Math.min(width, mol.x));
            }
            if (mol.y < 0 || mol.y > height) {
                mol.vy *= -1;
                mol.y = Math.max(0, Math.min(height, mol.y));
            }
        });
    }

    checkNucleation(width, height) {
        const nucleationRate = NucleationModel.calculateNucleationRate(
            this.h2so4_conc, 
            this.nh3_conc, 
            this.temperature
        );
        
        const probability = nucleationRate * 1e-6 * 0.01;
        
        if (Math.random() < probability) {
            const h2so4Molecules = this.molecules.filter(m => m.type === 'h2so4');
            const nh3Molecules = this.molecules.filter(m => m.type === 'nh3');
            
            const minNH3 = this.activeModel === 'ternary' ? 2 : 0;
            if (h2so4Molecules.length >= 3 && nh3Molecules.length >= minNH3) {
                const centerX = Math.random() * width;
                const centerY = Math.random() * height;
                
                const clusterRadius = NucleationModel.calculateCriticalRadius(
                    this.h2so4_conc, 
                    this.nh3_conc, 
                    this.temperature
                );
                
                this.clusters.push({
                    x: centerX,
                    y: centerY,
                    vx: (Math.random() - 0.5) * 0.5,
                    vy: (Math.random() - 0.5) * 0.5,
                    radius: Math.max(clusterRadius, 1.5),
                    moleculeCount: 3 + minNH3,
                    age: 0,
                    modelType: this.activeModel
                });
                
                for (let i = 0; i < 3 && i < h2so4Molecules.length; i++) {
                    const idx = this.molecules.findIndex(m => m === h2so4Molecules[i]);
                    if (idx !== -1) this.molecules.splice(idx, 1);
                }
                for (let i = 0; i < minNH3 && i < nh3Molecules.length; i++) {
                    const idx = this.molecules.findIndex(m => m === nh3Molecules[i]);
                    if (idx !== -1) this.molecules.splice(idx, 1);
                }
            }
        }
    }

    updateClusters(dt, width, height) {
        for (let i = this.clusters.length - 1; i >= 0; i--) {
            const cluster = this.clusters[i];
            cluster.age += dt;
            
            cluster.x += cluster.vx * dt * 30;
            cluster.y += cluster.vy * dt * 30;
            
            if (cluster.x < 0 || cluster.x > width) cluster.vx *= -1;
            if (cluster.y < 0 || cluster.y > height) cluster.vy *= -1;
            cluster.x = Math.max(10, Math.min(width - 10, cluster.x));
            cluster.y = Math.max(10, Math.min(height - 10, cluster.y));
            
            if (cluster.moleculeCount >= 20 || cluster.radius >= 8) {
                this.particles.push({
                    x: cluster.x,
                    y: cluster.y,
                    vx: cluster.vx * 0.5,
                    vy: cluster.vy * 0.5,
                    radius: cluster.radius,
                    moleculeCount: cluster.moleculeCount,
                    growth: 0,
                    modelType: cluster.modelType
                });
                this.clusters.splice(i, 1);
            }
        }
    }

    updateParticles(dt, width, height) {
        this.particles.forEach(particle => {
            particle.x += particle.vx * dt * 20;
            particle.y += particle.vy * dt * 20;
            
            if (particle.x < 0 || particle.x > width) particle.vx *= -1;
            if (particle.y < 0 || particle.y > height) particle.vy *= -1;
            particle.x = Math.max(10, Math.min(width - 10, particle.x));
            particle.y = Math.max(10, Math.min(height - 10, particle.y));
        });
    }

    checkGrowth() {
        this.molecules = this.molecules.filter(mol => {
            for (const cluster of this.clusters) {
                const dx = mol.x - cluster.x;
                const dy = mol.y - cluster.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                
                if (dist < cluster.radius + mol.radius) {
                    cluster.moleculeCount++;
                    cluster.radius = Math.min(10, cluster.radius + 0.2);
                    return false;
                }
            }
            
            for (const particle of this.particles) {
                const dx = mol.x - particle.x;
                const dy = mol.y - particle.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                
                if (dist < particle.radius + mol.radius) {
                    particle.moleculeCount++;
                    particle.growth += 0.1;
                    if (particle.growth >= 1) {
                        particle.radius = Math.min(30, particle.radius + 0.5);
                        particle.growth = 0;
                    }
                    return false;
                }
            }
            
            return true;
        });
        
        if (this.molecules.length < 100) {
            const width = 800;
            const height = 450;
            for (let i = 0; i < 10; i++) {
                const type = Math.random() < 0.4 ? 'h2so4' : 'nh3';
                this.molecules.push({
                    type: type,
                    x: Math.random() * width,
                    y: Math.random() * height,
                    vx: (Math.random() - 0.5) * (type === 'h2so4' ? 2 : 2.5),
                    vy: (Math.random() - 0.5) * (type === 'h2so4' ? 2 : 2.5),
                    radius: type === 'h2so4' ? 4 : 3
                });
            }
        }
    }

    updateSizeDistribution() {
        this.sizeDistribution = new Array(20).fill(0);
        
        const allParticles = [...this.clusters, ...this.particles];
        allParticles.forEach(p => {
            const diameter = p.radius * 2;
            const binIndex = Math.min(19, Math.floor(diameter / 3));
            this.sizeDistribution[binIndex]++;
        });
    }

    getStats() {
        const criticalRadius = NucleationModel.calculateCriticalRadius(
            this.h2so4_conc,
            this.nh3_conc,
            this.temperature
        );
        
        const nucleationRate = NucleationModel.calculateNucleationRate(
            this.h2so4_conc,
            this.nh3_conc,
            this.temperature
        );
        
        const allParticles = [...this.clusters, ...this.particles];
        const totalCount = allParticles.length;
        
        let avgDiameter = 0;
        let totalSurfaceArea = 0;
        let totalVolume = 0;
        let sumLogDiameter = 0;
        
        if (totalCount > 0) {
            avgDiameter = allParticles.reduce((sum, p) => sum + p.radius * 2, 0) / totalCount;
            
            allParticles.forEach(p => {
                const diameter = p.radius * 2;
                totalSurfaceArea += Math.PI * Math.pow(diameter, 2);
                totalVolume += (Math.PI / 6) * Math.pow(diameter, 3);
                sumLogDiameter += Math.log(diameter);
            });
        }
        
        const geometricMeanDiameter = totalCount > 0 ? Math.exp(sumLogDiameter / totalCount) : 0;
        
        const volumeScalingFactor = 1e-6;
        const numberConcentration = totalCount * 1e6;
        const surfaceConcentration = totalSurfaceArea * volumeScalingFactor;
        const volumeConcentration = totalVolume * volumeScalingFactor;
        
        const sigma = Thermodynamics.calculateSurfaceTension(this.temperature);
        const pSatWater = Thermodynamics.calculateWaterSaturationVaporPressure(this.temperature);
        const pSatH2SO4 = Thermodynamics.calculateH2SO4SaturationVaporPressure(this.temperature);
        
        return {
            criticalRadius: criticalRadius.toFixed(3),
            nucleationRate: nucleationRate.toExponential(2),
            particleCount: totalCount,
            avgDiameter: avgDiameter.toFixed(2),
            totalNumberConcentration: numberConcentration,
            totalSurfaceConcentration: surfaceConcentration.toFixed(4),
            totalVolumeConcentration: volumeConcentration.toFixed(6),
            geometricMeanDiameter: geometricMeanDiameter.toFixed(2),
            activeModel: this.activeModel,
            surfaceTension: sigma.toFixed(4),
            waterSaturationPressure: (pSatWater / 1000).toFixed(4),
            h2so4SaturationPressure: pSatH2SO4.toExponential(2),
            sizeDistribution: this.sizeDistribution.map((count, i) => ({
                diameter: (i * 3 + 1.5).toFixed(1),
                count: count
            }))
        };
    }

    reset() {
        this.particles = [];
        this.clusters = [];
        this.molecules = [];
        this.sizeDistribution = new Array(20).fill(0);
    }
}
