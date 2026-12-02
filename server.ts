import 'dotenv/config';
import express, { type Response } from 'express';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  createAuthMiddleware,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type AuthRequest,
} from './server/auth.ts';
import { importAllCsvData } from './server/csvImporter.ts';
import { generateSchemaSql, generateSeedSql } from './server/sqlGenerator.ts';
import { FleetStore } from './server/store.ts';
import type { UserRole } from './src/shared/types.ts';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const store = new FleetStore();
  await store.initFromSupabaseIfAvailable();

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const token = url.searchParams.get('token') || '';
    const session = verifySessionToken(token);
    if (!session) {
      ws.close(1008, 'Unauthorized');
      return;
    }
    ws.send(JSON.stringify({ event: 'connected', timestamp: new Date().toISOString() }));
  });

  store.setBroadcaster((event, payload) => {
    const msg = JSON.stringify({ event, payload, timestamp: new Date().toISOString() });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    });
  });

  const requireAuth = createAuthMiddleware((id) => store.getUserById(id));

  function requireAdmin(req: AuthRequest, res: Response): boolean {
    if (req.authUser?.role !== 'Admin') {
      res.status(403).json({ error: 'Acesso restrito a administradores.' });
      return false;
    }
    return true;
  }

  function requireWriteForUnit(req: AuthRequest, res: Response, vehicleUnit: string): boolean {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Não autenticado.' });
      return false;
    }
    if (user.role === 'Colaborador') {
      res.status(403).json({ error: 'Perfil Colaborador possui acesso somente leitura.' });
      return false;
    }
    if (user.role === 'Usuário Padrão' && user.unidadeCodigo !== vehicleUnit) {
      res.status(403).json({
        error: `Permissão negada: seu perfil está vinculado à unidade ${user.unidadeCodigo} e este veículo pertence à unidade ${vehicleUnit}.`,
      });
      return false;
    }
    return true;
  }

  // --- Public Auth Bootstrap & Login ---
  app.get('/api/auth/status', (_req, res) => {
    res.json({
      needsAdminSetup: store.getUsersCount() === 0,
      adminPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE),
      units: store.getPublicState().units,
      supabaseInfo: store.getSupabaseInfo(),
    });
  });

  app.post('/api/auth/bootstrap-admin', async (req, res) => {
    try {
      if (store.getUsersCount() > 0) {
        res.status(409).json({ error: 'Administrador inicial já foi configurado. Faça login.' });
        return;
      }
      const { nome, email, password, unidadeCodigo } = req.body as {
        nome?: string;
        email?: string;
        password?: string;
        unidadeCodigo?: string;
      };
      if (!nome?.trim() || !email?.trim() || !password || password.length < 4) {
        res.status(400).json({ error: 'Informe nome, e-mail válido e senha com ao menos 4 caracteres.' });
        return;
      }
      const user = await store.createUser({
        nome: nome.trim(),
        email: email.trim(),
        password,
        role: 'Admin',
        unidadeCodigo: unidadeCodigo || 'MATRIZ',
      });
      const token = signSessionToken(user);
      res.json({ token, user });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      if (!email?.trim() || !password) {
        res.status(400).json({ error: 'Informe e-mail e senha.' });
        return;
      }
      const cleanEmail = email.trim().toLowerCase();
      const envPasscode = process.env.ADMIN_PASSCODE;

      let existing = await store.getUserByEmail(cleanEmail);
      if (envPasscode && password === envPasscode) {
        if (!existing) {
          const created = await store.createUser({
            nome: cleanEmail.split('@')[0] || 'Administrador',
            email: cleanEmail,
            password,
            role: 'Admin',
            unidadeCodigo: 'MATRIZ',
          });
          const token = signSessionToken(created);
          res.json({ token, user: created });
          return;
        }
        const { passwordHash: _ph, ...safe } = existing;
        const token = signSessionToken(safe);
        res.json({ token, user: safe });
        return;
      }

      if (!existing) {
        res.status(401).json({ error: 'Credenciais inválidas.' });
        return;
      }
      if (!existing.ativo) {
        res.status(403).json({ error: 'Usuário desativado pelo administrador.' });
        return;
      }
      const ok = verifyPassword(password, existing.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'Credenciais inválidas.' });
        return;
      }
      const { passwordHash: _ph, ...safe } = existing;
      const token = signSessionToken(safe);
      res.json({ token, user: safe });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    const user = await store.getUserById(req.authUser!.userId);
    if (!user) {
      res.status(401).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const { passwordHash: _ph, ...safe } = user;
    res.json({ user: safe });
  });

  // --- Protected State & Operations ---
  app.get('/api/state', requireAuth, (_req, res) => {
    res.json(store.getPublicState());
  });

  app.get('/api/sql', requireAuth, (_req, res) => {
    const imported = importAllCsvData();
    res.json({
      schemaSql: generateSchemaSql(),
      seedSql: generateSeedSql(imported),
    });
  });

  app.post('/api/supabase/sync', requireAuth, async (req: AuthRequest, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const result = await store.syncCsvToSupabase();
      res.json({ ...result, supabaseInfo: store.getSupabaseInfo() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/units', requireAuth, async (req: AuthRequest, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const unit = await store.upsertUnit(req.body);
      res.json({ unit });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/vehicles', requireAuth, async (req: AuthRequest, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const vehicle = await store.upsertVehicle(req.body);
      res.json({ vehicle });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.put('/api/rules/:id', requireAuth, async (req: AuthRequest, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const rule = await store.updatePreventiveRule({ ...req.body, id: req.params.id });
      res.json({ rule });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/vehicles/:placa/odometer', requireAuth, async (req: AuthRequest, res) => {
    try {
      const vehicle = store.getVehicle(String(req.params.placa));
      if (!vehicle) {
        res.status(404).json({ error: 'Veículo não encontrado.' });
        return;
      }
      if (!requireWriteForUnit(req, res, vehicle.unidadeCodigo)) return;

      const { kmNovo, observacao } = req.body as { kmNovo: number; observacao?: string };
      const result = await store.updateVehicleOdometer({
        placa: vehicle.placa,
        kmNovo: Number(kmNovo),
        observacao,
        registradoPor: req.authUser!.email,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/maintenances', requireAuth, async (req: AuthRequest, res) => {
    try {
      const vehicle = store.getVehicle(req.body.placa);
      if (!vehicle) {
        res.status(404).json({ error: 'Veículo não encontrado.' });
        return;
      }
      if (!requireWriteForUnit(req, res, vehicle.unidadeCodigo)) return;

      const result = await store.logMaintenance({
        ...req.body,
        placa: vehicle.placa,
        kmExecucao: Number(req.body.kmExecucao),
        valor: Number(req.body.valor || 0),
        createdBy: req.authUser!.email,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/financial', requireAuth, async (req: AuthRequest, res) => {
    try {
      const vehicle = store.getVehicle(req.body.placa);
      if (!vehicle) {
        res.status(404).json({ error: 'Veículo não encontrado.' });
        return;
      }
      if (!requireWriteForUnit(req, res, vehicle.unidadeCodigo)) return;

      const record = await store.addFinancialRecord({
        ...req.body,
        placa: vehicle.placa,
        valor: Number(req.body.valor || 0),
        createdBy: req.authUser!.email,
      });
      res.json({ record });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/budgets', requireAuth, async (req: AuthRequest, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const budget = await store.upsertBudget(req.body);
      res.json({ budget });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    if (req.authUser?.role === 'Colaborador') {
      res.status(403).json({ error: 'Colaborador não pode alterar notificações.' });
      return;
    }
    await store.markNotificationRead(String(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    if (req.authUser?.role === 'Colaborador') {
      res.status(403).json({ error: 'Colaborador não pode alterar notificações.' });
      return;
    }
    await store.markAllNotificationsRead();
    res.json({ ok: true });
  });

  app.put('/api/notifications/email-config', requireAuth, async (req: AuthRequest, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const config = await store.updateEmailConfig(req.body);
      res.json({ config });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/notifications/dispatch-email', requireAuth, async (req: AuthRequest, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const log = await store.dispatchEmailAlerts(req.body.destinatarios);
      res.json({ log });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Admin User Management ---
  app.post('/api/users', requireAuth, async (req: AuthRequest, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const { nome, email, password, role, unidadeCodigo } = req.body as {
        nome: string;
        email: string;
        password: string;
        role: UserRole;
        unidadeCodigo: string;
      };
      if (!nome || !email || !password || password.length < 4) {
        res.status(400).json({ error: 'Nome, e-mail e senha (>= 4 caracteres) são obrigatórios.' });
        return;
      }
      const user = await store.createUser({ nome, email, password, role, unidadeCodigo });
      res.json({ user });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/users/:id', requireAuth, async (req: AuthRequest, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const user = await store.updateUser(String(req.params.id), req.body);
      res.json({ user });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Vite / Static Frontend ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`FrotaGest server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
