document.addEventListener('DOMContentLoaded', () => {
    const simulation = new AerosolSimulation(
        'simulation-canvas', 
        'chart-canvas',
        'evolution-canvas',
        'timeseries-canvas'
    );

    const h2so4Slider = document.getElementById('h2so4-slider');
    const nh3Slider = document.getElementById('nh3-slider');
    const tempSlider = document.getElementById('temp-slider');
    const speedSlider = document.getElementById('speed-slider');

    const h2so4Value = document.getElementById('h2so4-value');
    const nh3Value = document.getElementById('nh3-value');
    const tempValue = document.getElementById('temp-value');
    const speedValue = document.getElementById('speed-value');

    const startBtn = document.getElementById('start-btn');
    const pauseBtn = document.getElementById('pause-btn');
    const resetBtn = document.getElementById('reset-btn');
    const snapshotBtn = document.getElementById('snapshot-btn');
    const historyBtn = document.getElementById('history-btn');
    const recordBtn = document.getElementById('record-btn');
    const clearTimeseriesBtn = document.getElementById('clear-timeseries-btn');

    const historyModal = document.getElementById('history-modal');
    const closeBtn = document.querySelector('.close-btn');
    const historyList = document.getElementById('history-list');
    const clearHistoryBtn = document.getElementById('clear-history-btn');

    function updateParameters() {
        const h2so4 = parseFloat(h2so4Slider.value);
        const nh3 = parseFloat(nh3Slider.value);
        const temp = parseFloat(tempSlider.value);
        const speed = parseFloat(speedSlider.value);

        h2so4Value.textContent = `${h2so4.toExponential(1)} cm⁻³`;
        nh3Value.textContent = `${nh3.toExponential(1)} cm⁻³`;
        tempValue.textContent = `${temp} K`;
        speedValue.textContent = `${speed.toFixed(1)}x`;

        simulation.setParameters(h2so4, nh3, temp);
        simulation.setSpeed(speed);
    }

    h2so4Slider.addEventListener('input', updateParameters);
    nh3Slider.addEventListener('input', updateParameters);
    tempSlider.addEventListener('input', updateParameters);
    speedSlider.addEventListener('input', updateParameters);

    startBtn.addEventListener('click', () => {
        simulation.start();
        startBtn.disabled = true;
        startBtn.style.opacity = '0.5';
        pauseBtn.disabled = false;
        pauseBtn.style.opacity = '1';
    });

    pauseBtn.addEventListener('click', () => {
        simulation.pause();
        startBtn.disabled = false;
        startBtn.style.opacity = '1';
        pauseBtn.disabled = true;
        pauseBtn.style.opacity = '0.5';
    });

    resetBtn.addEventListener('click', () => {
        simulation.reset();
        startBtn.disabled = false;
        startBtn.style.opacity = '1';
        pauseBtn.disabled = false;
        pauseBtn.style.opacity = '1';
        recordBtn.textContent = '开始记录';
        recordBtn.classList.remove('btn-danger');
        recordBtn.classList.add('btn-info');
    });

    recordBtn.addEventListener('click', () => {
        const isRecording = simulation.toggleRecording();
        if (isRecording) {
            recordBtn.textContent = '停止记录';
            recordBtn.classList.remove('btn-info');
            recordBtn.classList.add('btn-danger');
        } else {
            recordBtn.textContent = '开始记录';
            recordBtn.classList.remove('btn-danger');
            recordBtn.classList.add('btn-info');
        }
    });

    clearTimeseriesBtn.addEventListener('click', async () => {
        if (confirm('确定要清除所有趋势数据吗？')) {
            simulation.clearTimeSeries();
            simulation.drawEvolution();
            simulation.drawTimeSeries();
            try {
                await fetch('/api/timeseries', { method: 'DELETE' });
            } catch (e) {}
            showNotification('趋势数据已清除', 'success');
        }
    });

    snapshotBtn.addEventListener('click', async () => {
        const state = simulation.getCurrentState();
        try {
            const response = await fetch('/api/snapshot', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(state)
            });
            const result = await response.json();
            if (result.message) {
                showNotification('快照已保存！', 'success');
            }
        } catch (error) {
            console.error('Error saving snapshot:', error);
            showNotification('保存失败，请检查服务器是否运行', 'error');
        }
    });

    historyBtn.addEventListener('click', async () => {
        await loadHistory();
        historyModal.classList.add('show');
    });

    closeBtn.addEventListener('click', () => {
        historyModal.classList.remove('show');
    });

    historyModal.addEventListener('click', (e) => {
        if (e.target === historyModal) {
            historyModal.classList.remove('show');
        }
    });

    clearHistoryBtn.addEventListener('click', async () => {
        if (confirm('确定要清空所有历史快照吗？')) {
            try {
                await fetch('/api/snapshots', { method: 'DELETE' });
                await loadHistory();
                showNotification('历史记录已清空', 'success');
            } catch (error) {
                console.error('Error clearing history:', error);
                showNotification('清空失败', 'error');
            }
        }
    });

    async function loadHistory() {
        try {
            const response = await fetch('/api/snapshots');
            const snapshots = await response.json();
            
            if (snapshots.length === 0) {
                historyList.innerHTML = '<div class="empty-history">暂无历史快照</div>';
                return;
            }

            historyList.innerHTML = snapshots.map(snap => `
                <div class="history-item">
                    <div class="history-item-header">
                        <span class="history-item-id">#${snap.id}</span>
                        <span class="history-item-time">${new Date(snap.timestamp).toLocaleString('zh-CN')}</span>
                    </div>
                    <div class="history-item-data">
                        <span>模型: <strong>${snap.active_model || 'N/A'}</strong></span>
                        <span>温度: <strong>${snap.temperature} K</strong></span>
                        <span>H₂SO₄: <strong>${snap.h2so4_concentration.toExponential(2)}</strong></span>
                        <span>NH₃: <strong>${snap.nh3_concentration.toExponential(2)}</strong></span>
                        <span>临界半径: <strong>${snap.critical_radius.toFixed(2)} nm</strong></span>
                        <span>成核速率: <strong>${snap.nucleation_rate.toExponential(2)}</strong></span>
                        <span>数浓度: <strong>${snap.total_number_concentration ? snap.total_number_concentration.toExponential(2) + ' cm⁻³' : 'N/A'}</strong></span>
                        <span>表面张力: <strong>${snap.surface_tension ? snap.surface_tension.toFixed(4) + ' N/m' : 'N/A'}</strong></span>
                    </div>
                </div>
            `).join('');
        } catch (error) {
            console.error('Error loading history:', error);
            historyList.innerHTML = '<div class="empty-history">加载失败，请检查服务器是否运行</div>';
        }
    }

    function showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 15px 25px;
            border-radius: 8px;
            color: white;
            font-weight: 500;
            z-index: 2000;
            animation: slideIn 0.3s ease;
            ${type === 'success' ? 'background: linear-gradient(135deg, #10b981, #059669);' : ''}
            ${type === 'error' ? 'background: linear-gradient(135deg, #ef4444, #dc2626);' : ''}
            ${type === 'info' ? 'background: linear-gradient(135deg, #3b82f6, #2563eb);' : ''}
        `;
        notification.textContent = message;
        document.body.appendChild(notification);

        setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease';
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }

    const style = document.createElement('style');
    style.textContent = `
        @keyframes slideIn {
            from { transform: translateX(100%); opacity: 0; }
            to { transform: translateX(0); opacity: 1; }
        }
        @keyframes slideOut {
            from { transform: translateX(0); opacity: 1; }
            to { transform: translateX(100%); opacity: 0; }
        }
    `;
    document.head.appendChild(style);

    updateParameters();
    simulation.draw();
    simulation.drawChart();
    simulation.drawEvolution();
    simulation.drawTimeSeries();
    simulation.updateUI();

    pauseBtn.disabled = true;
    pauseBtn.style.opacity = '0.5';
});
