/**
 * Vipra Realty — admin panel + API (Express + MySQL)
 * Startup file for Hostinger's Node.js app setup.
 * Hostinger/Passenger sets process.env.PORT; locally it defaults to 3000.
 */
require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');
const { UPLOAD_DIR } = require('./src/uploads');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/public', express.static(path.join(__dirname, 'public')));
// Brochures are shown only in the flipbook viewer (/api/brochure/:id), never as static files.
app.use('/uploads/brochures', (req, res) => res.status(404).send('Not found'));
app.use('/uploads', express.static(UPLOAD_DIR));

app.use(session({
  name: 'vr_sid',
  secret: process.env.SESSION_SECRET || 'please-change-this-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 },
}));

// trust the Hostinger/Passenger proxy so secure cookies & protocol work
app.set('trust proxy', 1);

app.use('/adminvr', require('./routes/admin'));
app.use('/api', require('./routes/api'));

// public website (static) served at the web root
app.use(express.static(path.join(__dirname, 'site')));

app.use((req, res) => res.status(404).send('Not found'));

// Central error handler — keeps the app alive if a route throws
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  const json = req.path.startsWith('/api');
  res.status(500)[json ? 'json' : 'send'](json ? { error: 'Server error' } : 'Server error');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Vipra Realty admin running on port ' + PORT + ' — uploads in ' + UPLOAD_DIR));

// On startup: drop retired columns, then reconcile the category tree.
// Non-fatal: if the DB isn't reachable yet, log and carry on.
const _boot = require('./src/bootstrap');
_boot.dropLegacyColumns()
  .then(() => _boot.ensureCategoryTree())
  .then(() => _boot.ensureFieldsTable())
  .then(() => _boot.ensureMaintenanceColumn())
  .then(() => _boot.ensureStampDutyColumn())
  .then(() => _boot.ensureImageSourceColumn())
  .then(() => _boot.ensureBrokerageLabelColumns())
  .then(() => _boot.ensureUnitTypeColumn())
  .then(() => _boot.ensureProjectNameColumn())
  .then(() => _boot.migrateCityNames())
  .then(() => require('./src/images').convertExisting(require('./src/db')))
  .then((n) => { if (n) console.log('Converted ' + n + ' photos to WebP'); })
  .then(() => _boot.backfillHighlights())
  .then(() => _boot.dedupeBrochures())
  .then((n) => { if (n) console.log('Deduplicated ' + n + ' brochure file(s)'); })
  .then(() => console.log('Schema migrations + category tree reconciled'))
  .catch((e) => console.error('Startup DB maintenance skipped:', e.code || e.message));
