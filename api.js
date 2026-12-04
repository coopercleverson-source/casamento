// Comunicação com o servidor (Google Apps Script). Sem API_URL, usa um servidor de mentira no próprio navegador.
const API = (() => {
  const URL_API = (window.CONFIG && CONFIG.API_URL || '').trim();
  const DEMO = !URL_API;
  const LIMITE = CONFIG.LIMITE_FOTOS || 12;

  async function get(params) {
    const r = await fetch(URL_API + '?' + new URLSearchParams(params), { redirect: 'follow' });
    return r.json();
  }
  async function post(body) {
    const r = await fetch(URL_API, { method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    return r.json();
  }

  function urlFoto(f, tam) {
    if (f.dataUrl) return f.dataUrl;
    return 'https://drive.google.com/thumbnail?id=' + f.fileId + '&sz=w' + (tam || 1600);
  }
  function urlBaixar(f) { return f.dataUrl || ('https://drive.google.com/uc?export=download&id=' + f.fileId); }
  function urlFotoAlt(f, tam) { return 'https://lh3.googleusercontent.com/d/' + f.fileId + '=w' + (tam || 1600); }

  // ---------- modo demonstração ----------
  const mem = {};
  const db = {
    ler(k, pad) { try { const v = localStorage.getItem('demo_' + k); return v ? JSON.parse(v) : pad; } catch (e) { return mem[k] || pad; } },
    gravar(k, v) { try { localStorage.setItem('demo_' + k, JSON.stringify(v)); } catch (e) { mem[k] = v; } },
  };
  const demo = {
    status(deviceId) {
      const a = db.ler('aparelhos', {})[deviceId];
      return { ok: true, registrado: !!a, enviadas: a ? a.enviadas : 0, limite: a ? LIMITE + (a.extra || 0) : LIMITE, bloqueado: !!(a && a.bloqueado), rodada: db.ler('rodada', ''), encerrado: db.ler('encerrado', false) };
    },
    registrar(q) {
      const ap = db.ler('aparelhos', {});
      ap[q.deviceId] = Object.assign(ap[q.deviceId] || { enviadas: 0, extra: 0, bloqueado: false }, { nome: q.nome, local: q.local });
      db.gravar('aparelhos', ap); return demo.status(q.deviceId);
    },
    enviar(q) {
      const fotos = db.ler('fotos', []), ap = db.ler('aparelhos', {});
      if (fotos.some(f => f.id === q.id)) return Object.assign(demo.status(q.deviceId), { duplicada: true });
      const a = ap[q.deviceId] || (ap[q.deviceId] = { nome: q.nome, local: q.local, enviadas: 0, extra: 0, bloqueado: false });
      if (a.bloqueado) return { ok: false, erro: 'bloqueado' };
      if (db.ler('encerrado', false)) return { ok: false, erro: 'encerrado' };
      if (a.enviadas >= LIMITE + (a.extra || 0)) return { ok: false, erro: 'limite' };
      a.enviadas++;
      fotos.push({ id: q.id, deviceId: q.deviceId, nome: q.nome, local: q.local, criadoEm: q.criadoEm, status: 'pendente',
                   iaDecisao: '', iaMotivo: '', dataUrl: 'data:image/jpeg;base64,' + q.imagem });
      db.gravar('fotos', fotos); db.gravar('aparelhos', ap);
      setTimeout(() => { // simula a IA aprovando depois de alguns segundos
        const fs = db.ler('fotos', []), f = fs.find(x => x.id === q.id);
        if (f && f.status === 'pendente') { f.iaDecisao = 'APROVAR'; f.iaMotivo = 'foto normal de festa (demonstração)';
          if (db.ler('iaAprova', true)) { f.status = 'aprovada'; f.aprovadoEm = Date.now(); } db.gravar('fotos', fs); }
      }, 4000);
      return demo.status(q.deviceId);
    },
    album() {
      return { ok: true, encerrado: db.ler('encerrado', false), fotos: db.ler('fotos', []).filter(f => f.status === 'aprovada').sort((a, b) => (a.aprovadoEm || 0) - (b.aprovadoEm || 0)) };
    },
    adminListar() {
      const ap = db.ler('aparelhos', {});
      return { ok: true, fotos: db.ler('fotos', []), iaAtiva: true, iaAprova: db.ler('iaAprova', true), encerrado: db.ler('encerrado', false), pastaUrl: '',
               aparelhos: Object.keys(ap).map(k => ({ deviceId: k, nome: ap[k].nome, local: ap[k].local, enviadas: ap[k].enviadas,
                                                    limite: LIMITE + (ap[k].extra || 0), bloqueado: ap[k].bloqueado })) };
    },
    adminAcao(q) {
      const fotos = db.ler('fotos', []), ap = db.ler('aparelhos', {});
      if (q.acao === 'modo') { db.gravar('iaAprova', !!q.valor); return { ok: true }; }
      if (q.acao === 'encerrar') { db.gravar('encerrado', !!q.valor); return { ok: true }; }
      if (q.acao === 'limpar_tudo') { db.gravar('encerrado', false); const n = fotos.length; db.gravar('fotos', []); db.gravar('aparelhos', {}); db.gravar('rodada', String(Date.now())); return { ok: true, apagadas: n }; }
      const mapa = { aprovar: 'aprovada', reprovar: 'quarentena', ocultar: 'oculta' };
      if (mapa[q.acao]) { const f = fotos.find(x => x.id === q.id); f.status = mapa[q.acao]; if (q.acao === 'aprovar') f.aprovadoEm = Date.now(); }
      const a = ap[q.deviceId];
      if (q.acao === 'bloquear' && a) { a.bloqueado = true; fotos.filter(f => f.deviceId === q.deviceId).forEach(f => f.status = 'quarentena'); }
      if (q.acao === 'desbloquear' && a) a.bloqueado = false;
      if (q.acao === 'mais_poses' && a) a.extra = (a.extra || 0) + LIMITE;
      db.gravar('fotos', fotos); db.gravar('aparelhos', ap); return { ok: true };
    },
  };
  const atraso = v => new Promise(r => setTimeout(() => r(v), 250));

  return {
    DEMO, urlFoto, urlFotoAlt, urlBaixar,
    status: id => DEMO ? atraso(demo.status(id)) : get({ action: 'status', deviceId: id }),
    registrar: q => DEMO ? atraso(demo.registrar(q)) : post(Object.assign({ action: 'registrar' }, q)),
    enviar: q => DEMO ? atraso(demo.enviar(q)) : post(Object.assign({ action: 'enviar' }, q)),
    album: () => DEMO ? atraso(demo.album()) : get({ action: 'album', t: Date.now() }),
    adminListar: senha => DEMO ? atraso(demo.adminListar()) : post({ action: 'admin_listar', senha }),
    adminImagem: (senha, id, grande) => DEMO ? atraso({ ok: true, dataUrl: (db.ler('fotos', []).find(f => f.id === id) || {}).dataUrl })
                                             : post({ action: 'admin_imagem', senha, id, grande: !!grande }),
    adminAcao: (senha, q) => DEMO ? atraso(demo.adminAcao(q)) : post(Object.assign({ action: 'admin_acao', senha }, q)),
  };
})();

// util: id aleatório
function novoId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}
function guardar(k, v) { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) {} }
function pegar(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
