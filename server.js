const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3003;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database('./aerosol.db');

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    h2so4_concentration REAL,
    nh3_concentration REAL,
    temperature REAL,
    critical_radius REAL,
    nucleation_rate REAL,
    particle_count INTEGER,
    total_number_concentration REAL,
    total_surface_concentration REAL,
    total_volume_concentration REAL,
    geometric_mean_diameter REAL,
    active_model TEXT,
    surface_tension REAL,
    water_saturation_pressure REAL,
    h2so4_saturation_pressure REAL
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS size_distributions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    snapshot_id INTEGER,
    diameter REAL,
    count INTEGER,
    FOREIGN KEY (snapshot_id) REFERENCES snapshots(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS time_series (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    simulation_time REAL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    total_number_concentration REAL,
    geometric_mean_diameter REAL,
    nucleation_rate REAL,
    h2so4_concentration REAL,
    nh3_concentration REAL,
    temperature REAL
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_time_series_timestamp ON time_series(timestamp)`);
});

app.post('/api/snapshot', (req, res) => {
  const { 
    h2so4_concentration, 
    nh3_concentration, 
    temperature, 
    critical_radius, 
    nucleation_rate, 
    particle_count, 
    size_distribution,
    total_number_concentration,
    total_surface_concentration,
    total_volume_concentration,
    geometric_mean_diameter,
    active_model,
    surface_tension,
    water_saturation_pressure,
    h2so4_saturation_pressure
  } = req.body;

  db.run(`INSERT INTO snapshots (
    h2so4_concentration, nh3_concentration, temperature, 
    critical_radius, nucleation_rate, particle_count,
    total_number_concentration, total_surface_concentration, 
    total_volume_concentration, geometric_mean_diameter,
    active_model, surface_tension,
    water_saturation_pressure, h2so4_saturation_pressure
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      h2so4_concentration, nh3_concentration, temperature, 
      critical_radius, nucleation_rate, particle_count,
      total_number_concentration, total_surface_concentration, 
      total_volume_concentration, geometric_mean_diameter,
      active_model, surface_tension,
      water_saturation_pressure, h2so4_saturation_pressure
    ],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      const snapshotId = this.lastID;

      if (size_distribution && size_distribution.length > 0) {
        const stmt = db.prepare(`INSERT INTO size_distributions (snapshot_id, diameter, count) VALUES (?, ?, ?)`);
        size_distribution.forEach(bin => {
          stmt.run(snapshotId, bin.diameter, bin.count);
        });
        stmt.finalize();
      }

      res.json({ id: snapshotId, message: 'Snapshot saved successfully' });
    }
  );
});

app.get('/api/snapshots', (req, res) => {
  db.all(`SELECT * FROM snapshots ORDER BY timestamp DESC LIMIT 50`, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

app.get('/api/snapshot/:id', (req, res) => {
  const snapshotId = req.params.id;

  db.get(`SELECT * FROM snapshots WHERE id = ?`, [snapshotId], (err, snapshot) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!snapshot) {
      return res.status(404).json({ error: 'Snapshot not found' });
    }

    db.all(`SELECT * FROM size_distributions WHERE snapshot_id = ?`, [snapshotId], (err, sizeDistribution) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ ...snapshot, size_distribution: sizeDistribution });
    });
  });
});

app.delete('/api/snapshots', (req, res) => {
  db.run(`DELETE FROM size_distributions`, (err) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    db.run(`DELETE FROM snapshots`, (err) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ message: 'All snapshots cleared' });
    });
  });
});

app.post('/api/timeseries', (req, res) => {
  const {
    simulation_time,
    total_number_concentration,
    geometric_mean_diameter,
    nucleation_rate,
    h2so4_concentration,
    nh3_concentration,
    temperature
  } = req.body;

  db.run(`INSERT INTO time_series (
    simulation_time, total_number_concentration, geometric_mean_diameter,
    nucleation_rate, h2so4_concentration, nh3_concentration, temperature
  ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      simulation_time, total_number_concentration, geometric_mean_diameter,
      nucleation_rate, h2so4_concentration, nh3_concentration, temperature
    ],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ id: this.lastID, message: 'Time series point saved successfully' });
    }
  );
});

app.get('/api/timeseries', (req, res) => {
  const limit = parseInt(req.query.limit) || 500;
  db.all(`SELECT * FROM time_series ORDER BY timestamp DESC LIMIT ?`, [limit], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows.reverse());
  });
});

app.delete('/api/timeseries', (req, res) => {
  db.run(`DELETE FROM time_series`, (err) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ message: 'All time series data cleared' });
  });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
});
