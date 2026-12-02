const express = require('express');
const jsonwebtoken = require('jsonwebtoken');
const { expressjwt: jwt } = require('express-jwt');
const { createLogger, format, transports } = require('winston');
const client = require('prom-client');

const app = express();
const PORT = 3000;
const SECRET_KEY = 'edulearn_secret_key';

app.use(express.json());

// --- AÇÃO 3: Configuração do Logger Winston (JSON) ---
const logger = createLogger({
  level: 'info',
  format: format.combine(
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.json()
  ),
  transports: [
    new transports.Console()
  ],
});

// --- AÇÃO 4: Configuração do Prometheus ---
client.collectDefaultMetrics();

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duração das requisições HTTP em segundos',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.1, 0.5, 1, 2.5, 5]
});

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const delta = (Date.now() - start) / 1000;
    httpRequestDuration.labels(req.method, req.path, res.statusCode).observe(delta);
  });
  next();
});

// --- AÇÃO 2 e 3: Rota de emissão de token JWT + Log ---
app.get('/token', (req, res) => {
  const user = req.query.user || 'guest';
  const role = req.query.role || 'professor';
  const payload = { sub: user, role };
  const token = jsonwebtoken.sign(payload, SECRET_KEY, { expiresIn: '1h' });

  logger.info('Token emitido', { user, role, timestamp: new Date().toISOString() });
  res.json({ token });
});

// --- AÇÃO 2: Middleware JWT protegendo /users ---
app.use(
  '/users',
  jwt({ secret: SECRET_KEY, algorithms: ['HS256'] })
);

// --- Rota protegida /users + Log de acesso ---
app.get('/users', (req, res) => {
  logger.info('Acesso a /users', { user: req.auth.sub, role: req.auth.role });
  res.json([
    {
      id: 1,
      name: 'Alice Silva',
      role: 'professora',
      email: 'alice.silva@edulearn.com',
      department: 'Ciência da Computação'
    }
  ]);
});

// --- AÇÃO 4: Endpoint de métricas do Prometheus ---
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', client.register.contentType);
  res.end(await client.register.metrics());
});

// --- AÇÃO 3: Tratamento de erros de autenticação + Log de erro ---
app.use((err, req, res, next) => {
  if (err.name === 'UnauthorizedError') {
    logger.error('Falha na autenticação JWT', {
      path: req.path,
      error: err.message,
      ip: req.ip
    });
    return res.status(401).json({ error: 'Token inválido ou ausente' });
  }
  next(err);
});


app.get('/calc', (req, res) => {
  const expr = (req.query.expr || '2+2').replace(/\s+/g, '');
  const match = expr.match(/^(-?\d+(?:\.\d+)?)([+\-*/])(-?\d+(?:\.\d+)?)$/);
  if (!match) return res.json({ result: null });

  const a = Number(match[1]);
  const op = match[2];
  const b = Number(match[3]);
  const ops = { '+': a + b, '-': a - b, '*': a * b, '/': b !== 0 ? a / b : null };

  res.json({ result: ops[op] });
});

app.listen(PORT, () => {
  console.log(`Servidor EduAPI rodando em http://localhost:${PORT}`);
});