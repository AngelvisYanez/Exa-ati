import type { IaProvider, LlmProvider } from '@/lib/ia-providers';

const API_URL = process.env.NEXT_PUBLIC_SRI_API_URL || '/api';

const TOKEN_KEY = 'sri_access_token';
const REFRESH_KEY = 'sri_refresh_token';
const USER_KEY = 'sri_user';

let refreshPromise: Promise<boolean> | null = null;

export interface SessionEmpresa {
  id: string;
  nombre: string;
  ruc: string | null;
}

export interface SessionUser {
  id: string;
  email: string;
  rol: string;
  tenantId: string | null;
  ruc?: string;
  nombre?: string;
  /** Plan de suscripción de la cuenta: emprendedor | contador | despacho */
  planCodigo?: string;
  planNombre?: string;
  planPeriodo?: string;
  planEstado?: string;
  planOrigen?: string | null;
  planVigenteHasta?: string | null;
  daysRemaining?: number | null;
  maxEmpresas?: number;
  precioMensual?: number;
  moneda?: string;
  empresaActiva?: SessionEmpresa | null;
  empresas?: SessionEmpresa[];
  modulos?: string[];
}

export interface Comprobante {
  id: string;
  tipoComprobante: string; // '01' = Factura, '07' = Retencion, etc.
  serie?: string;
  secuencial: string;
  claveAcceso: string;
  fechaEmision: string;
  estado: string; // 'AUTORIZADO', 'PENDIENTE', 'RECHAZADO', etc.
  estadoSri?: string;
  importeTotal: number;
  subtotal?: number;
  propina?: number;
  numeroAutorizacion?: string;
  fechaAutorizacion?: string;
  receptorRazonSocial: string;
  receptorIdentificacion: string;
  receptorEmail?: string;
  emisor?: {
    ruc: string;
    razonSocial: string;
    nombreComercial: string;
  };
  categoria?: string;
  totalIva?: number;
  documentosRelacionados?: string;
}

const getAuthToken = () => {
  if (typeof window !== 'undefined') {
    return localStorage.getItem(TOKEN_KEY);
  }
  return null;
};

export const setAuthToken = (token: string) => {
  if (typeof window !== 'undefined') {
    localStorage.setItem(TOKEN_KEY, token);
  }
};

export const removeAuthToken = () => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(TOKEN_KEY);
  }
};

export const setSession = (data: {
  accessToken: string;
  refreshToken?: string;
  user: SessionUser;
}) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_KEY, data.accessToken);
  if (data.refreshToken) localStorage.setItem(REFRESH_KEY, data.refreshToken);
  localStorage.setItem(USER_KEY, JSON.stringify(data.user));
  // httpOnly cookie is set by the login/refresh API response — do not mirror in JS
};

export const getSession = (): { user: SessionUser } | null => {
  if (typeof window === 'undefined') return null;
  const token = localStorage.getItem(TOKEN_KEY);
  const userRaw = localStorage.getItem(USER_KEY);
  if (!token || !userRaw) return null;
  try {
    return { user: JSON.parse(userRaw) as SessionUser };
  } catch {
    return null;
  }
};

export const clearSession = () => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
  // Clear httpOnly cookies via API (fire-and-forget)
  void fetch(`${API_URL}/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  }).catch(() => {});
};

async function request(endpoint: string, options: RequestInit = {}) {
  const token = getAuthToken();
  const selectedRuc = typeof window !== 'undefined' ? localStorage.getItem('sri_selected_ruc') : null;
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(selectedRuc ? { 'x-selected-ruc': selectedRuc } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 401 && typeof window !== 'undefined') {
    const refreshed = await attemptTokenRefresh();
    if (refreshed) {
      const newToken = getAuthToken();
      const newHeaders = {
        ...headers,
        Authorization: `Bearer ${newToken}`,
      };
      const retryResponse = await fetch(`${API_URL}${endpoint}`, {
        ...options,
        headers: newHeaders,
      });
      if (retryResponse.ok) {
        return retryResponse.json();
      }
      const retryErr = await retryResponse.json().catch(() => ({}));
      throw new Error(retryErr.message || `API request failed: ${retryResponse.status}`);
    }
    clearSession();
    throw new Error('Sesión expirada');
  }

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    const message = errData.message || `API request failed: ${response.status}`;
    if (
      typeof window !== 'undefined' &&
      message.includes('No se encontró un emisor vinculado')
    ) {
      window.dispatchEvent(new CustomEvent('sri:no-emisor', { detail: { message } }));
      return { success: false, message, needVincular: true };
    }
    throw new Error(message);
  }

  return response.json();
}

async function attemptTokenRefresh(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const refreshToken =
        typeof window !== 'undefined' ? localStorage.getItem(REFRESH_KEY) : null;
      if (!refreshToken) return false;

      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (!res.ok) return false;

      const data = await res.json();
      if (data.accessToken) {
        localStorage.setItem(TOKEN_KEY, data.accessToken);
        const maxAge = 60 * 60 * 24;
        document.cookie = `${TOKEN_KEY}=${data.accessToken}; path=/; max-age=${maxAge}; SameSite=Lax`;
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export const sriClient = {
  request: request,
  isAuthenticated(): boolean {
    return !!getAuthToken();
  },

  async login(email: string, password: string) {
    const response = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email, password }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.message || `API request failed: ${response.status}`);
    }

    const data = await response.json();
    if (data.accessToken) {
      setSession({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      });
    }
    return data;
  },

  async register(
    email: string,
    password: string,
    rol = 'USER',
    nombre?: string,
    extra?: {
      razonSocial?: string;
      ruc?: string;
      telefono?: string;
      ciudad?: string;
      planCodigo?: string;
      periodo?: 'mensual' | 'anual';
      modalidad?: 'prueba' | 'compra';
    }
  ) {
    return request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        rol,
        nombre,
        razonSocial: extra?.razonSocial,
        ruc: extra?.ruc,
        telefono: extra?.telefono,
        ciudad: extra?.ciudad,
        planCodigo: extra?.planCodigo,
        periodo: extra?.periodo,
        modalidad: extra?.modalidad,
      }),
    });
  },

  /** Lista empresas (tenants) de la cuenta del usuario. */
  async listEmpresas() {
    return request('/auth/empresas');
  },

  /** Cambia la empresa activa (nuevo JWT con tenantId). */
  async switchEmpresa(tenantId: string) {
    const data = await request('/auth/empresas', {
      method: 'PUT',
      body: JSON.stringify({ tenantId }),
    });
    if (data.accessToken && data.user) {
      setSession({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      });
    }
    return data;
  },

  /** Crea otra empresa bajo la misma cuenta (cupo del plan). */
  async createEmpresa(nombre: string, ruc?: string | null) {
    return request('/auth/empresas', {
      method: 'POST',
      body: JSON.stringify({ nombre, ruc: ruc || null }),
    });
  },

  logout() {
    clearSession();
  },

  getSession() {
    return getSession();
  },

  async vincularSri(ruc: string, sriPassword: string) {
    return request('/sri/vincular', {
      method: 'POST',
      body: JSON.stringify({ ruc, sriPassword }),
    });
  },

  async getComprobantes(params: {
    limit?: number;
    page?: number;
    tipo?: string;
    estado?: string;
    rucEmisor?: string;
    fechaDesde?: string;
    fechaHasta?: string;
  } = {}) {
    const query = new URLSearchParams();
    if (params.limit) query.append('limit', params.limit.toString());
    if (params.page) query.append('page', params.page.toString());
    if (params.tipo) query.append('tipo', params.tipo);
    if (params.estado) query.append('estado', params.estado);
    if (params.rucEmisor) query.append('rucEmisor', params.rucEmisor);
    if (params.fechaDesde) query.append('fechaDesde', params.fechaDesde);
    if (params.fechaHasta) query.append('fechaHasta', params.fechaHasta);

    const queryString = query.toString() ? `?${query.toString()}` : '';
    return request(`/sri/comprobantes${queryString}`);
  },

  async getComprobanteDetail(claveAcceso: string) {
    return request(`/sri/comprobantes/${claveAcceso}`);
  },

  async getXml(claveAcceso: string): Promise<string> {
    const token = getAuthToken();
    const headers = {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    const response = await fetch(`${API_URL}/sri/comprobantes/${claveAcceso}/xml`, { headers });
    if (!response.ok) throw new Error('No se pudo obtener el XML autorizado.');
    return response.text();
  },

  async emitirGeneral(data: { tipo: string; emisorRuc: string; ambiente?: string; serie?: string; cotizacionId?: string; datos: any }) {
    return request('/sri/emitir', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async emitirFactura(facturaData: any) {
    return request('/sri/emitir/factura', {
      method: 'POST',
      body: JSON.stringify(facturaData),
    });
  },

  async emitirNotaCredito(notaCreditoData: any) {
    return request('/sri/emitir/nota-credito', {
      method: 'POST',
      body: JSON.stringify(notaCreditoData),
    });
  },

  async emitirRetencion(retencionData: any) {
    return request('/sri/emitir/retencion', {
      method: 'POST',
      body: JSON.stringify(retencionData),
    });
  },

  async retryPendientesSri() {
    return request('/sri/comprobantes/retry-pending', {
      method: 'POST',
    });
  },

  async getEnProcesoCount(): Promise<number> {
    const res = await request('/sri/comprobantes?estado=EN_PROCESO&limit=1');
    return (res as any)?.meta?.total || 0;
  },

  async getPprCount(): Promise<number> {
    const res = await request('/sri/comprobantes?estado=PPR&limit=1');
    return (res as any)?.meta?.total || 0;
  },

  async verificarEstadoSri(claveAcceso: string) {
    return request(`/sri/verificar/${claveAcceso}`);
  },

  async uploadCertificado(formData: FormData) {
    const token = getAuthToken();
    const headers = {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    const response = await fetch(`${API_URL}/certificates/upload-cert`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!response.ok) {
      throw new Error('Error al subir firma digital .p12');
    }
    return response.json();
  },

  async importXmls(xmls: string[]) {
    return request('/sri/comprobantes/import', {
      method: 'POST',
      body: JSON.stringify({ xmls }),
    });
  },

  async syncSri(params: {
    modo?: 'completo' | 'pendientes' | 'emitidos' | 'recibidos';
    limite?: number;
    fechaDesde?: string;
    fechaHasta?: string;
    sincronizarPeriodo?: boolean;
    clavesAcceso?: string[];
  } = {}) {
    const { sincronizarPeriodo: _, ...rest } = params;
    const controller = new AbortController();
    const timeoutMs = parseInt(process.env.NEXT_PUBLIC_SRI_SYNC_TIMEOUT_MS || '480000', 10);
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await request('/sri/comprobantes/sync', {
        method: 'POST',
        body: JSON.stringify(rest),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('La sincronización tardó demasiado. Intenta con un período más corto o modo pendientes.');
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  },

  async categorizeComprobante(claveAcceso: string, categoria: string) {
    return request(`/sri/comprobantes/${claveAcceso}/categorize`, {
      method: 'PUT',
      body: JSON.stringify({ categoria }),
    });
  },

  async retryPending() {
    return request('/sri/comprobantes/retry-pending', {
      method: 'POST',
    });
  },

  async getEmisor() {
    return request('/sri/emisor');
  },

  async getMobileQr() {
    return request('/sri/mobile-qr');
  },

  async chat(
    message: string,
    history: { role: 'user' | 'assistant'; content: string }[] = [],
    opts?: { pathname?: string; proposalId?: string; decision?: 'confirm' | 'cancel'; action?: { name: string; args: Record<string, unknown> }; documento?: { nombre: string; texto: string; truncado: boolean }; interpretar?: boolean; signal?: AbortSignal }
  ) {
    return request('/chat', {
      method: 'POST',
      signal: opts?.signal,
      body: JSON.stringify(opts?.proposalId
        ? { proposalId: opts.proposalId, decision: opts.decision }
        : opts?.action ? { action: opts.action } : { message, history, pathname: opts?.pathname, documento: opts?.documento, interpretar: opts?.interpretar }),
    });
  },

  async readChatFile(nombre: string, contenido: string) {
    return request('/chat/archivo', { method: 'POST', body: JSON.stringify({ nombre, contenido }) });
  },

  async getWhatsappStatus() {
    return request('/whatsapp/status');
  },

  async updateWhatsappPreferences(notifDocumentos: boolean, notifGeneracion: boolean) {
    return request('/whatsapp/preferences', {
      method: 'PUT',
      body: JSON.stringify({ notifDocumentos, notifGeneracion }),
    });
  },

  /** Avisos elegidos (códigos del catálogo) y límite diario propio; null usa el tope del plan. */
  async updateWhatsappAvisos(cambios: { avisos?: string[]; limiteDiario?: number | null }) {
    return request('/whatsapp/preferences', {
      method: 'PUT',
      body: JSON.stringify(cambios),
    });
  },

  /** Destino de los avisos: un número, un grupo o canal de la lista, o vacío para el chat propio. */
  async updateWhatsappDestino(destino: string | { tipo: 'grupo' | 'canal'; id: string }) {
    return request('/whatsapp/preferences', {
      method: 'PUT',
      body: JSON.stringify({ destino }),
    });
  },

  /** Grupos y canales del número vinculado donde se pueden publicar los avisos. */
  async getWhatsappDestinos(): Promise<{ grupos: { id: string; nombre: string }[]; canales: { id: string; nombre: string }[] }> {
    return request('/whatsapp/destinos');
  },

  /** Abre la sesión de WhatsApp de la empresa. El QR llega en getWhatsappStatus. */
  async connectWhatsapp() {
    return request('/whatsapp/connect', {
      method: 'POST',
    });
  },

  async disconnectWhatsapp() {
    return request('/whatsapp/disconnect', {
      method: 'POST',
    });
  },

  async sendWhatsappTest() {
    return request('/whatsapp/send-test', {
      method: 'POST',
    });
  },

  async getAuditoria(params: { fechaDesde?: string; fechaHasta?: string } = {}) {
    const query = new URLSearchParams();
    if (params.fechaDesde) query.append('fechaDesde', params.fechaDesde);
    if (params.fechaHasta) query.append('fechaHasta', params.fechaHasta);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/sri/auditoria${qs}`);
  },

  async runAuditoria(params: { fechaDesde?: string; fechaHasta?: string } = {}) {
    return request('/sri/auditoria', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  async getNotificaciones(params: { fechaDesde?: string; fechaHasta?: string } = {}) {
    const query = new URLSearchParams();
    if (params.fechaDesde) query.append('fechaDesde', params.fechaDesde);
    if (params.fechaHasta) query.append('fechaHasta', params.fechaHasta);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/notificaciones${qs}`);
  },

  async markNotificacionesRead(data: { ids?: string[]; all?: boolean }) {
    return request('/notificaciones', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async getDeclaraciones(params: { fechaDesde?: string; fechaHasta?: string } = {}) {
    const query = new URLSearchParams();
    if (params.fechaDesde) query.append('fechaDesde', params.fechaDesde);
    if (params.fechaHasta) query.append('fechaHasta', params.fechaHasta);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/sri/declaraciones${qs}`);
  },

  async presentarDeclaracion(data: {
    periodo?: string;
    modo?: 'ASISTIDO' | 'OTP';
    otpVerificado?: boolean;
    otp?: string;
    fechaDesde?: string;
    fechaHasta?: string;
  } = {}) {
    return request('/sri/declaraciones', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getConfiguracion() {
    return request('/configuracion');
  },

  async updateConfiguracion(data: {
    notifDocumentos?: boolean;
    notifGeneracion?: boolean;
    notifEmail?: boolean;
  }) {
    return request('/configuracion', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async getIaConfig() {
    return request('/configuracion/ia');
  },

  async updateIaConfig(data: {
    provider?: IaProvider;
    model?: string | null;
    geminiApiKey?: string;
    claudeApiKey?: string;
  }) {
    return request('/configuracion/ia', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async testIaConnection(data: {
    provider: LlmProvider;
    model?: string;
    apiKey?: string;
  }) {
    return request('/configuracion/ia/test', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getChatStatus(signal?: AbortSignal) {
    return request('/chat/status', { signal });
  },

  async getChatHome(signal?: AbortSignal) {
    return request('/chat/resumen', { signal });
  },

  async getSyncStatus() {
    return request('/sri/sync/status');
  },

  async testSriConnection() {
    return request('/sri/test-connection', {
      method: 'POST',
    });
  },

  async getEmisores() {
    return request('/sri/emisores');
  },

  async desvincularSri(ruc: string) {
    return request('/sri/desvincular', {
      method: 'POST',
      body: JSON.stringify({ ruc }),
    });
  },

  async getClientes() {
    return request('/clientes');
  },

  async createCliente(data: { email: string; password?: string; nombre: string; ruc?: string; rol?: string }) {
    return request('/clientes', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateCliente(id: string, data: { email?: string; password?: string; nombre?: string; ruc?: string | null; activo?: boolean; rol?: string }) {
    return request(`/clientes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteCliente(id: string) {
    return request(`/clientes/${id}`, {
      method: 'DELETE',
    });
  },

  getPdfUrl(claveAcceso: string): string {
    return `${API_URL}/sri/comprobantes/${claveAcceso}/pdf`;
  },

  getXmlUrl(claveAcceso: string): string {
    return `${API_URL}/sri/comprobantes/${claveAcceso}/xml`;
  }
};

