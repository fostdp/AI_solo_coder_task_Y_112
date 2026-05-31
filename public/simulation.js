class AerosolSimulation {
    constructor(canvasId, chartCanvasId, evolutionCanvasId, timeseriesCanvasId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        this.chartCanvas = document.getElementById(chartCanvasId);
        this.chartCtx = this.chartCanvas.getContext('2d');
        this.evolutionCanvas = document.getElementById(evolutionCanvasId);
        this.evolutionCtx = this.evolutionCanvas.getContext('2d');
        this.timeseriesCanvas = document.getElementById(timeseriesCanvasId);
        this.timeseriesCtx = this.timeseriesCanvas.getContext('2d');
        
        this.particleSystem = new ParticleSystem();
        this.isRunning = false;
        this.speed = 1;
        this.lastTime = 0;
        this.animationId = null;
        
        this.simulationTime = 0;
        this.isRecording = false;
        this.timeSeriesData = [];
        this.evolutionData = [];
        this.maxEvolutionFrames = 100;
        
        this.resizeCanvas();
        window.addEventListener('resize', () => this.resizeCanvas());
    }

    resizeCanvas() {
        const container = this.canvas.parentElement;
        const rect = container.getBoundingClientRect();
        
        this.canvas.width = rect.width - 40;
        this.canvas.height = 450;
        
        this.chartCanvas.width = this.chartCanvas.parentElement.clientWidth - 40;
        this.chartCanvas.height = 200;
        
        this.evolutionCanvas.width = this.evolutionCanvas.parentElement.clientWidth - 40;
        this.evolutionCanvas.height = 200;
        
        this.timeseriesCanvas.width = this.timeseriesCanvas.parentElement.clientWidth - 40;
        this.timeseriesCanvas.height = 200;
        
        if (!this.isRunning) {
            this.draw();
            this.drawChart();
            this.drawEvolution();
            this.drawTimeSeries();
        }
    }

    setParameters(h2so4_conc, nh3_conc, temperature) {
        this.particleSystem.setParameters(h2so4_conc, nh3_conc, temperature);
    }

    setSpeed(speed) {
        this.speed = speed;
    }

    start() {
        if (this.isRunning) return;
        
        if (this.particleSystem.molecules.length === 0) {
            this.particleSystem.initializeMolecules(150, this.canvas.width, this.canvas.height);
        }
        
        this.isRunning = true;
        this.lastTime = performance.now();
        this.animate();
    }

    pause() {
        this.isRunning = false;
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
    }

    reset() {
        this.pause();
        this.simulationTime = 0;
        this.particleSystem.reset();
        this.particleSystem.initializeMolecules(150, this.canvas.width, this.canvas.height);
        this.clearTimeSeries();
        this.draw();
        this.drawChart();
        this.drawEvolution();
        this.drawTimeSeries();
        this.updateUI();
        this.updateTimeDisplay();
    }

    toggleRecording() {
        this.isRecording = !this.isRecording;
        return this.isRecording;
    }

    recordTimePoint() {
        const stats = this.particleSystem.getStats();
        const timePoint = {
            time: this.simulationTime,
            nucleationRate: parseFloat(stats.nucleationRate),
            numberConcentration: stats.totalNumberConcentration,
            geometricMeanDiameter: parseFloat(stats.geometricMeanDiameter),
            h2so4Conc: this.particleSystem.h2so4_conc,
            nh3Conc: this.particleSystem.nh3_conc,
            temperature: this.particleSystem.temperature
        };
        
        this.timeSeriesData.push(timePoint);
        if (this.timeSeriesData.length > 500) {
            this.timeSeriesData.shift();
        }
        
        this.evolutionData.push({
            time: this.simulationTime,
            distribution: [...this.particleSystem.sizeDistribution]
        });
        if (this.evolutionData.length > this.maxEvolutionFrames) {
            this.evolutionData.shift();
        }
    }

    clearTimeSeries() {
        this.timeSeriesData = [];
        this.evolutionData = [];
    }

    animate() {
        if (!this.isRunning) return;
        
        const currentTime = performance.now();
        const dt = Math.min((currentTime - this.lastTime) / 1000, 0.1) * this.speed;
        this.lastTime = currentTime;
        
        this.simulationTime += dt;
        
        this.particleSystem.update(dt, this.canvas.width, this.canvas.height);
        
        if (this.isRecording && this.simulationTime % 0.1 < dt) {
            this.recordTimePoint();
        }
        
        this.draw();
        this.drawChart();
        this.drawEvolution();
        this.drawTimeSeries();
        this.updateUI();
        this.updateTimeDisplay();
        
        this.animationId = requestAnimationFrame(() => this.animate());
    }

    updateTimeDisplay() {
        const timeEl = document.getElementById('simulation-time');
        if (timeEl) {
            timeEl.textContent = `模拟时间: ${this.simulationTime.toFixed(1)} s`;
        }
    }

    draw() {
        const ctx = this.ctx;
        const width = this.canvas.width;
        const height = this.canvas.height;
        
        ctx.clearRect(0, 0, width, height);
        
        this.drawBackground(ctx, width, height);
        
        this.particleSystem.molecules.forEach(mol => {
            this.drawMolecule(ctx, mol);
        });
        
        this.particleSystem.clusters.forEach(cluster => {
            this.drawCluster(ctx, cluster);
        });
        
        this.particleSystem.particles.forEach(particle => {
            this.drawParticle(ctx, particle);
        });
    }

    drawBackground(ctx, width, height) {
        const gradient = ctx.createRadialGradient(
            width / 2, height / 2, 0,
            width / 2, height / 2, Math.max(width, height) / 2
        );
        gradient.addColorStop(0, '#1e293b');
        gradient.addColorStop(1, '#0f172a');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        for (let i = 0; i < 50; i++) {
            const x = (i * 137.5) % width;
            const y = (i * 73.7) % height;
            ctx.beginPath();
            ctx.arc(x, y, 1, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    drawMolecule(ctx, mol) {
        const colors = {
            h2so4: '#fbbf24',
            nh3: '#34d399'
        };
        
        const color = colors[mol.type] || '#ffffff';
        
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
        
        ctx.beginPath();
        ctx.arc(mol.x, mol.y, mol.radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        
        ctx.restore();
        
        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.font = '6px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const label = mol.type === 'h2so4' ? 'S' : 'N';
        ctx.fillText(label, mol.x, mol.y);
    }

    drawCluster(ctx, cluster) {
        ctx.save();
        
        const gradient = ctx.createRadialGradient(
            cluster.x, cluster.y, 0,
            cluster.x, cluster.y, cluster.radius
        );
        gradient.addColorStop(0, '#c4b5fd');
        gradient.addColorStop(0.7, '#a78bfa');
        gradient.addColorStop(1, '#7c3aed');
        
        ctx.shadowColor = '#a78bfa';
        ctx.shadowBlur = 15;
        
        ctx.beginPath();
        ctx.arc(cluster.x, cluster.y, cluster.radius, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();
        
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.lineWidth = 1;
        ctx.stroke();
        
        ctx.restore();
        
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 8px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cluster.moleculeCount, cluster.x, cluster.y);
    }

    drawParticle(ctx, particle) {
        ctx.save();
        
        const gradient = ctx.createRadialGradient(
            particle.x, particle.y, 0,
            particle.x, particle.y, particle.radius
        );
        gradient.addColorStop(0, '#93c5fd');
        gradient.addColorStop(0.6, '#60a5fa');
        gradient.addColorStop(1, '#3b82f6');
        
        ctx.shadowColor = '#60a5fa';
        ctx.shadowBlur = 20;
        
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();
        
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.lineWidth = 2;
        ctx.stroke();
        
        ctx.restore();
        
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(particle.moleculeCount, particle.x, particle.y);
    }

    drawChart() {
        const ctx = this.chartCtx;
        const width = this.chartCanvas.width;
        const height = this.chartCanvas.height;
        const padding = { top: 20, right: 20, bottom: 30, left: 40 };
        const chartWidth = width - padding.left - padding.right;
        const chartHeight = height - padding.top - padding.bottom;
        
        ctx.clearRect(0, 0, width, height);
        
        ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
        ctx.fillRect(0, 0, width, height);
        
        const maxCount = Math.max(...this.particleSystem.sizeDistribution, 1);
        const binCount = this.particleSystem.sizeDistribution.length;
        const barWidth = chartWidth / binCount - 2;
        
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const y = padding.top + (chartHeight / 4) * i;
            ctx.beginPath();
            ctx.moveTo(padding.left, y);
            ctx.lineTo(width - padding.right, y);
            ctx.stroke();
        }
        
        this.particleSystem.sizeDistribution.forEach((count, i) => {
            const x = padding.left + i * (chartWidth / binCount);
            const barHeight = (count / maxCount) * chartHeight;
            const y = padding.top + chartHeight - barHeight;
            
            const gradient = ctx.createLinearGradient(x, y, x, padding.top + chartHeight);
            gradient.addColorStop(0, '#60a5fa');
            gradient.addColorStop(1, '#3b82f6');
            
            ctx.fillStyle = gradient;
            ctx.fillRect(x, y, barWidth, barHeight);
        });
        
        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px Arial';
        ctx.textAlign = 'center';
        
        for (let i = 0; i < binCount; i += 4) {
            const x = padding.left + i * (chartWidth / binCount) + barWidth / 2;
            const diameter = (i * 3 + 1.5).toFixed(0);
            ctx.fillText(`${diameter}nm`, x, height - 10);
        }
        
        ctx.save();
        ctx.translate(10, height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px Arial';
        ctx.fillText('粒子数', 0, 0);
        ctx.restore();
        
        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('粒径 (nm)', width / 2, height - 3);
    }

    drawEvolution() {
        const ctx = this.evolutionCtx;
        const width = this.evolutionCanvas.width;
        const height = this.evolutionCanvas.height;
        const padding = { top: 20, right: 20, bottom: 30, left: 40 };
        const chartWidth = width - padding.left - padding.right;
        const chartHeight = height - padding.top - padding.bottom;
        
        ctx.clearRect(0, 0, width, height);
        
        ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
        ctx.fillRect(0, 0, width, height);
        
        if (this.evolutionData.length === 0) {
            ctx.fillStyle = '#64748b';
            ctx.font = '12px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('开始记录后显示粒径演化热力图', width / 2, height / 2);
            return;
        }
        
        const numFrames = this.evolutionData.length;
        const numBins = this.evolutionData[0].distribution.length;
        const cellWidth = chartWidth / numFrames;
        const cellHeight = chartHeight / numBins;
        
        let maxCount = 0;
        this.evolutionData.forEach(frame => {
            frame.distribution.forEach(count => {
                maxCount = Math.max(maxCount, count);
            });
        });
        
        for (let frameIdx = 0; frameIdx < numFrames; frameIdx++) {
            const frame = this.evolutionData[frameIdx];
            for (let binIdx = 0; binIdx < numBins; binIdx++) {
                const count = frame.distribution[binIdx];
                const intensity = maxCount > 0 ? count / maxCount : 0;
                
                const x = padding.left + frameIdx * cellWidth;
                const y = padding.top + (numBins - 1 - binIdx) * cellHeight;
                
                const r = Math.floor(59 + intensity * 200);
                const g = Math.floor(130 - intensity * 80);
                const b = Math.floor(246 - intensity * 150);
                
                ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
                ctx.fillRect(x, y, cellWidth + 1, cellHeight + 1);
            }
        }
        
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const y = padding.top + (chartHeight / 4) * i;
            ctx.beginPath();
            ctx.moveTo(padding.left, y);
            ctx.lineTo(width - padding.right, y);
            ctx.stroke();
        }
        
        ctx.fillStyle = '#94a3b8';
        ctx.font = '9px Arial';
        ctx.textAlign = 'center';
        
        ctx.fillText('时间 →', width / 2 + padding.left / 2, height - 10);
        
        ctx.save();
        ctx.translate(12, height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText('粒径 →', 0, 0);
        ctx.restore();
        
        if (numFrames > 1) {
            const startTime = this.evolutionData[0].time;
            const endTime = this.evolutionData[numFrames - 1].time;
            ctx.fillText(`${startTime.toFixed(1)}s`, padding.left + 15, height - 8);
            ctx.fillText(`${endTime.toFixed(1)}s`, width - padding.right - 15, height - 8);
        }
    }

    drawTimeSeries() {
        const ctx = this.timeseriesCtx;
        const width = this.timeseriesCanvas.width;
        const height = this.timeseriesCanvas.height;
        const padding = { top: 20, right: 60, bottom: 30, left: 60 };
        const chartWidth = width - padding.left - padding.right;
        const chartHeight = height - padding.top - padding.bottom;
        
        ctx.clearRect(0, 0, width, height);
        
        ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
        ctx.fillRect(0, 0, width, height);
        
        if (this.timeSeriesData.length < 2) {
            ctx.fillStyle = '#64748b';
            ctx.font = '12px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('开始记录后显示实时趋势', width / 2, height / 2);
            return;
        }
        
        const data = this.timeSeriesData;
        const minTime = data[0].time;
        const maxTime = data[data.length - 1].time;
        
        let maxNucRate = 0, maxNumConc = 0;
        data.forEach(d => {
            maxNucRate = Math.max(maxNucRate, d.nucleationRate);
            maxNumConc = Math.max(maxNumConc, d.numberConcentration);
        });
        
        if (maxNucRate === 0) maxNucRate = 1;
        if (maxNumConc === 0) maxNumConc = 1;
        
        const xScale = (t) => padding.left + ((t - minTime) / (maxTime - minTime)) * chartWidth;
        const yScale1 = (v) => padding.top + chartHeight - (v / maxNucRate) * chartHeight;
        const yScale2 = (v) => padding.top + chartHeight - (v / maxNumConc) * chartHeight;
        
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const y = padding.top + (chartHeight / 4) * i;
            ctx.beginPath();
            ctx.moveTo(padding.left, y);
            ctx.lineTo(width - padding.right, y);
            ctx.stroke();
        }
        
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        data.forEach((d, i) => {
            const x = xScale(d.time);
            const y = yScale1(d.nucleationRate);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();
        
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        ctx.beginPath();
        data.forEach((d, i) => {
            const x = xScale(d.time);
            const y = yScale2(d.numberConcentration);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();
        
        ctx.fillStyle = '#f472b6';
        ctx.font = 'bold 10px Arial';
        ctx.textAlign = 'left';
        ctx.fillText('成核速率', width - padding.right + 5, padding.top + 15);
        
        ctx.fillStyle = '#34d399';
        ctx.fillText('数浓度', width - padding.right + 5, padding.top + 30);
        
        ctx.fillStyle = '#94a3b8';
        ctx.font = '9px Arial';
        ctx.textAlign = 'center';
        
        for (let i = 0; i <= 4; i++) {
            const x = padding.left + (chartWidth / 4) * i;
            const t = minTime + (maxTime - minTime) * (i / 4);
            ctx.fillText(`${t.toFixed(1)}s`, x, height - 10);
        }
        
        ctx.save();
        ctx.translate(15, height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('相对值', 0, 0);
        ctx.restore();
        
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('时间 (s)', width / 2, height - 3);
    }

    updateUI() {
        const stats = this.particleSystem.getStats();
        
        document.getElementById('critical-radius').textContent = `${stats.criticalRadius} nm`;
        document.getElementById('nucleation-rate').textContent = `${stats.nucleationRate} cm⁻³s⁻¹`;
        document.getElementById('number-concentration').textContent = stats.totalNumberConcentration.toExponential(2);
        document.getElementById('surface-concentration').textContent = stats.totalSurfaceConcentration;
        document.getElementById('volume-concentration').textContent = stats.totalVolumeConcentration;
        document.getElementById('geo-mean-diameter').textContent = `${stats.geometricMeanDiameter} nm`;
        
        const modelDisplay = {
            'binary': '二元(H₂SO₄-H₂O)',
            'ternary': '三元(H₂SO₄-NH₃-H₂O)',
            'transition': '过渡中...'
        };
        document.getElementById('nucleation-model').textContent = modelDisplay[stats.activeModel] || stats.activeModel;
        document.getElementById('surface-tension').textContent = stats.surfaceTension;
        document.getElementById('water-sat-pressure').textContent = stats.waterSaturationPressure;
    }

    getCurrentState() {
        const stats = this.particleSystem.getStats();
        return {
            h2so4_concentration: this.particleSystem.h2so4_conc,
            nh3_concentration: this.particleSystem.nh3_conc,
            temperature: this.particleSystem.temperature,
            critical_radius: parseFloat(stats.criticalRadius),
            nucleation_rate: parseFloat(stats.nucleationRate),
            particle_count: stats.particleCount,
            total_number_concentration: parseFloat(stats.totalNumberConcentration),
            total_surface_concentration: parseFloat(stats.totalSurfaceConcentration),
            total_volume_concentration: parseFloat(stats.totalVolumeConcentration),
            geometric_mean_diameter: parseFloat(stats.geometricMeanDiameter),
            active_model: stats.activeModel,
            surface_tension: parseFloat(stats.surfaceTension),
            water_saturation_pressure: parseFloat(stats.waterSaturationPressure),
            h2so4_saturation_pressure: parseFloat(stats.h2so4SaturationPressure),
            size_distribution: stats.sizeDistribution
        };
    }
}
