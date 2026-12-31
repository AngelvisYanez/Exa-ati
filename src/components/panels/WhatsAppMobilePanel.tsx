"use client";

import { useEffect, useRef, useState } from "react";
import { sriClient } from "@/lib/sriClient";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { toast } from "sonner";
import { Send } from "lucide-react";

interface WaMessage {
  id: string;
  sender: "in" | "out";
  text?: string;
  time: string;
  html?: string;
}

const initialWaMessages: WaMessage[] = [];

const estadoConfig: Record<string, { label: string; color: string; bg: string }> = {
  DESCONECTADO: { label: "Desconectado", color: "text-brand-gray-600", bg: "bg-brand-gray-100" },
  VINCULANDO: { label: "Falta escanear", color: "text-aviso", bg: "bg-aviso-pale" },
  CONECTADO: { label: "Conectado", color: "text-success", bg: "bg-success-pale" },
};

type TipoDestino = "propio" | "numero" | "grupo" | "canal";
type ChatDestino = { id: string; nombre: string };
type AvisoInfo = { codigo: string; nombre: string; detalle: string; incluido: boolean; activo: boolean; disponibleEn: string | null };
type UsoWhatsapp = { empresaHoy: number; cuentaHoy: number; cuentaMes: number };
type RespuestaAvisos = {
  avisos?: AvisoInfo[];
  limiteDiario?: number | null;
  topeDiario?: number;
  cupoMensual?: number | null;
  uso?: UsoWhatsapp | null;
};
type RespuestaDestino = { whatsappDestino?: string | null; whatsappDestinoNombre?: string | null; whatsappDestinoTipo?: TipoDestino };

const opcionesDestino: { tipo: TipoDestino; label: string }[] = [
  { tipo: "propio", label: "Mi chat" },
  { tipo: "numero", label: "Otro número" },
  { tipo: "grupo", label: "Grupo" },
  { tipo: "canal", label: "Canal" },
];

function getWaTime() {
  const d = new Date();
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

type WhatsAppMobilePanelProps = {
  /** El plan contratado incluye avisos por WhatsApp. */
  permitido: boolean;
  /** Avisa a la página para refrescar el resumen y los canales. */
  onChange?: () => void;
};

export default function WhatsAppMobilePanel({ permitido, onChange }: WhatsAppMobilePanelProps) {
  const [showDisconnectConfirm, setShowDisconnectConfirm] = useState(false);
  const [waMessages, setWaMessages] = useState<WaMessage[]>(initialWaMessages);
  const [waInput, setWaInput] = useState("");
  const [waTyping, setWaTyping] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(true);
  const waBodyRef = useRef<HTMLDivElement>(null);

  const [mobileQr, setMobileQr] = useState<string | null>(null);
  const [mobileUrl, setMobileUrl] = useState<string | null>(null);
  const [loadingMobile, setLoadingMobile] = useState(true);

  const [waNumero, setWaNumero] = useState("");
  const [destino, setDestino] = useState("");
  const [destinoGuardado, setDestinoGuardado] = useState("");
  const [destinoError, setDestinoError] = useState<string | null>(null);
  const [guardandoDestino, setGuardandoDestino] = useState(false);
  const [tipoGuardado, setTipoGuardado] = useState<TipoDestino>("propio");
  const [nombreGuardado, setNombreGuardado] = useState("");
  const [tipoSel, setTipoSel] = useState<TipoDestino>("propio");
  const [chatSel, setChatSel] = useState("");
  const [listas, setListas] = useState<{ grupos: ChatDestino[]; canales: ChatDestino[] } | null>(null);
  const [cargandoListas, setCargandoListas] = useState(false);
  const [listasError, setListasError] = useState<string | null>(null);
  const [waEstado, setWaEstado] = useState("DESCONECTADO");
  const [waQr, setWaQr] = useState<string | null>(null);
  const [servicioDisponible, setServicioDisponible] = useState(true);
  const [canalActivo, setCanalActivo] = useState(true);
  const [avisos, setAvisos] = useState<AvisoInfo[]>([]);
  const [guardandoAvisos, setGuardandoAvisos] = useState(false);
  const [limiteDiario, setLimiteDiario] = useState<number | null>(null);
  const [limiteTexto, setLimiteTexto] = useState("");
  const [limiteError, setLimiteError] = useState<string | null>(null);
  const [guardandoLimite, setGuardandoLimite] = useState(false);
  const [topeDiario, setTopeDiario] = useState(0);
  const [cupoMensual, setCupoMensual] = useState<number | null>(null);
  const [uso, setUso] = useState<UsoWhatsapp | null>(null);
  const [loadingWa, setLoadingWa] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  /** Avisos disponibles según el plan, límite diario y uso. */
  const aplicarAvisos = (res: RespuestaAvisos) => {
    setAvisos(res.avisos ?? []);
    setLimiteDiario(res.limiteDiario ?? null);
    setLimiteTexto(res.limiteDiario ? String(res.limiteDiario) : "");
    setLimiteError(null);
    setTopeDiario(res.topeDiario ?? 0);
    setCupoMensual(res.cupoMensual ?? null);
    setUso(res.uso ?? null);
  };

  /** Refleja el destino guardado (número, grupo o canal) en el formulario. */
  const aplicarDestino = (res: RespuestaDestino) => {
    const valor = res.whatsappDestino || "";
    const tipo = res.whatsappDestinoTipo || (valor ? "numero" : "propio");
    setDestinoGuardado(valor);
    setTipoGuardado(tipo);
    setNombreGuardado(res.whatsappDestinoNombre || "");
    setTipoSel(tipo);
    setDestino(tipo === "numero" ? valor : "");
    setChatSel(tipo === "grupo" || tipo === "canal" ? valor : "");
    setDestinoError(null);
  };

  useEffect(() => {
    const loadMobileQr = async () => {
      try {
        const res = await sriClient.getMobileQr();
        if (res.success) {
          setMobileQr(res.qr);
          setMobileUrl(res.url);
        }
      } catch (err) {
        console.error("Error al obtener QR móvil:", err);
      } finally {
        setLoadingMobile(false);
      }
    };

    const loadWaStatus = async () => {
      try {
        const res = await sriClient.getWhatsappStatus();
        if (res.success) {
          setWaEstado(res.whatsappEstado);
          setWaNumero(res.whatsappNumero || "");
          aplicarDestino(res);
          aplicarAvisos(res);
          setCanalActivo(res.canalActivo);
          setWaQr(res.qr);
          setServicioDisponible(res.servicioDisponible);
        }
      } catch (err) {
        console.error("Error al obtener estado de WhatsApp:", err);
      } finally {
        setLoadingWa(false);
      }
    };

    if (sriClient.isAuthenticated()) {
      loadMobileQr();
      loadWaStatus();
    } else {
      setLoadingMobile(false);
      setLoadingWa(false);
    }
  }, []);

  // Mientras falta escanear, consulta la sesión: el QR cambia cada pocos segundos.
  useEffect(() => {
    if (waEstado !== "VINCULANDO") return;
    let activo = true;
    let timer: ReturnType<typeof setTimeout>;
    const consultar = async () => {
      try {
        const res = await sriClient.getWhatsappStatus();
        if (!activo) return;
        setServicioDisponible(res.servicioDisponible);
        setWaQr(res.qr);
        if (res.whatsappEstado !== "VINCULANDO") {
          const conectado = res.whatsappEstado === "CONECTADO";
          setWaEstado(res.whatsappEstado);
          setWaNumero(res.whatsappNumero || "");
          aplicarDestino(res);
          setListas(null);
          setCanalActivo(res.canalActivo);
          setActionMsg(conectado ? "WhatsApp vinculado correctamente." : "El código QR venció sin escanearse. Genera otro para continuar.");
          onChange?.();
          return;
        }
      } catch (err) {
        console.error("Error al consultar la vinculación:", err);
      }
      if (activo) timer = setTimeout(consultar, 3000);
    };
    timer = setTimeout(consultar, 1500);
    return () => {
      activo = false;
      clearTimeout(timer);
    };
    // onChange cambia en cada render de la página y no debe reiniciar la consulta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waEstado]);

  useEffect(() => {
    if (waBodyRef.current) {
      waBodyRef.current.scrollTop = waBodyRef.current.scrollHeight;
    }
  }, [waMessages, waTyping]);

  const handleConnectWa = async () => {
    try {
      setLoadingWa(true);
      setActionMsg(null);
      setWaQr(null);
      const res = await sriClient.connectWhatsapp();
      setServicioDisponible(true);
      setWaEstado(res.estado);
      setWaNumero(res.numero || "");
      if (res.estado === "CONECTADO") {
        setCanalActivo(true);
        setActionMsg("WhatsApp vinculado correctamente.");
      }
      onChange?.();
    } catch (err: unknown) {
      setActionMsg(err instanceof Error ? err.message : "No se pudo generar el código QR.");
    } finally {
      setLoadingWa(false);
    }
  };

  const handleDisconnectWa = async () => {
    setShowDisconnectConfirm(true);
  };

  const confirmDisconnectWa = async () => {
    try {
      setLoadingWa(true);
      setActionMsg(null);
      const res = await sriClient.disconnectWhatsapp();
      if (res.success) {
        setWaEstado("DESCONECTADO");
        setWaNumero("");
        aplicarDestino({});
        setListas(null);
        setWaQr(null);
        setActionMsg("WhatsApp desvinculado.");
        onChange?.();
        toast.success("WhatsApp desvinculado correctamente");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al desconectar.";
      setActionMsg(msg);
      toast.error(msg);
    } finally {
      setLoadingWa(false);
      setShowDisconnectConfirm(false);
    }
  };

  const cambiarAviso = async (codigo: string, activo: boolean) => {
    const previos = avisos;
    const siguientes = avisos.map((a) => (a.codigo === codigo ? { ...a, activo } : a));
    setAvisos(siguientes);
    setGuardandoAvisos(true);
    try {
      await sriClient.updateWhatsappAvisos({ avisos: siguientes.filter((a) => a.incluido && a.activo).map((a) => a.codigo) });
    } catch (err: unknown) {
      setAvisos(previos);
      toast.error(err instanceof Error ? err.message : "No se pudieron guardar los avisos. Inténtalo de nuevo.");
    } finally {
      setGuardandoAvisos(false);
    }
  };

  const guardarLimite = async (valor: number | null) => {
    setGuardandoLimite(true);
    setLimiteError(null);
    try {
      const res = await sriClient.updateWhatsappAvisos({ limiteDiario: valor });
      setLimiteDiario(res.limiteDiario ?? null);
      setLimiteTexto(res.limiteDiario ? String(res.limiteDiario) : "");
      toast.success(res.limiteDiario
        ? `Recibirás hasta ${res.limiteDiario} avisos al día en esta empresa`
        : `Se usa el tope de tu plan: ${topeDiario} avisos al día`);
    } catch (err: unknown) {
      setLimiteError(err instanceof Error ? err.message : "No se pudo guardar el límite. Inténtalo de nuevo.");
    } finally {
      setGuardandoLimite(false);
    }
  };

  const limiteEfectivo = limiteDiario ?? topeDiario;

  const cargarListas = async () => {
    setCargandoListas(true);
    setListasError(null);
    try {
      const res = await sriClient.getWhatsappDestinos();
      setListas({ grupos: res.grupos, canales: res.canales });
    } catch (err: unknown) {
      setListasError(err instanceof Error ? err.message : "No se pudo leer la lista. Inténtalo de nuevo.");
    } finally {
      setCargandoListas(false);
    }
  };

  // Los grupos y canales se leen del número vinculado solo cuando se van a elegir.
  useEffect(() => {
    if (waEstado === "CONECTADO" && (tipoSel === "grupo" || tipoSel === "canal") && !listas && !cargandoListas && !listasError) {
      cargarListas();
    }
    // cargarListas solo depende del estado que ya vigila este efecto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waEstado, tipoSel, listas, cargandoListas, listasError]);

  const guardarDestino = async (valor: string | { tipo: "grupo" | "canal"; id: string }) => {
    setGuardandoDestino(true);
    setDestinoError(null);
    try {
      const res = await sriClient.updateWhatsappDestino(valor);
      aplicarDestino({ whatsappDestino: res.destino, whatsappDestinoNombre: res.destinoNombre, whatsappDestinoTipo: res.destinoTipo });
      toast.success(
        res.destinoTipo === "grupo" ? `Los avisos se publicarán en el grupo «${res.destinoNombre}»`
          : res.destinoTipo === "canal" ? `Los avisos se publicarán en el canal «${res.destinoNombre}»`
            : res.destino ? `Los avisos llegarán al ${res.destino}` : "Los avisos llegarán a tu propio chat"
      );
    } catch (err: unknown) {
      setDestinoError(err instanceof Error ? err.message : "No se pudo guardar el destino. Inténtalo de nuevo.");
    } finally {
      setGuardandoDestino(false);
    }
  };

  const guardarSeleccion = () => {
    if (tipoSel === "propio") return guardarDestino("");
    if (tipoSel === "numero") return guardarDestino(destino);
    if (!chatSel) {
      setDestinoError(tipoSel === "grupo" ? "Elige un grupo de la lista." : "Elige un canal de la lista.");
      return;
    }
    return guardarDestino({ tipo: tipoSel, id: chatSel });
  };

  const sinCambios = tipoSel === tipoGuardado && (
    tipoSel === "propio" ||
    (tipoSel === "numero" ? destino.trim() === destinoGuardado : chatSel === destinoGuardado)
  );
  const chatsDisponibles = tipoSel === "grupo" ? listas?.grupos ?? [] : tipoSel === "canal" ? listas?.canales ?? [] : [];
  // El destino guardado pudo dejar de estar disponible: se muestra para que se entienda qué está activo.
  const chatsOpciones = tipoSel === tipoGuardado && destinoGuardado && !chatsDisponibles.some((c) => c.id === destinoGuardado)
    ? [{ id: destinoGuardado, nombre: `${nombreGuardado || destinoGuardado} (ya no disponible)` }, ...chatsDisponibles]
    : chatsDisponibles;
  const resumenDestino =
    tipoGuardado === "grupo" ? `Los avisos se publican en el grupo «${nombreGuardado}».`
      : tipoGuardado === "canal" ? `Los avisos se publican en el canal «${nombreGuardado}».`
        : tipoGuardado === "numero" ? `Los avisos salen del número vinculado y llegan al ${destinoGuardado}.`
          : "Ahora llegan a tu propio chat, que normalmente no suena. Elige otro número, un grupo o un canal para que suenen.";

  const handleSendTestNotification = async () => {
    try {
      setActionMsg(null);
      const res = await sriClient.sendWhatsappTest();
      if (res.success) {
        setActionMsg(res.message || "Notificación de prueba enviada.");
        const notifyMsg: WaMessage = {
          id: Math.random().toString(),
          sender: "in",
          time: getWaTime(),
          html: res.content?.replace(/\n/g, "<br/>") || res.message,
        };
        setWaMessages((prev) => [...prev, notifyMsg]);
      }
    } catch (err: any) {
      setActionMsg(err.message || "Error al enviar notificación.");
    }
  };

  const handleWaSend = async (text: string) => {
    if (!text.trim()) return;
    setShowQuickReplies(false);
    const userMsg: WaMessage = {
      id: Math.random().toString(),
      sender: "out",
      text,
      time: getWaTime(),
    };
    setWaMessages((prev) => [...prev, userMsg]);
    setWaInput("");
    setWaTyping(true);

    try {
      const history = waMessages
        .filter((m) => m.text || m.html)
        .slice(-10)
        .map((m) => ({
          role: (m.sender === "out" ? "user" : "assistant") as "user" | "assistant",
          content: m.text || (m.html ? m.html.replace(/<[^>]+>/g, " ") : ""),
        }));
      const res = await sriClient.chat(text, history);
      setWaTyping(false);
      if (res?.html) {
        setWaMessages((prev) => [
          ...prev,
          {
            id: Math.random().toString(),
            sender: "in",
            time: res.time || getWaTime(),
            html: res.html,
          },
        ]);
      }
    } catch (err: any) {
      setWaTyping(false);
      setWaMessages((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          sender: "in",
          text: `Error al consultar asistente: ${err.message || "sin conexión"}`,
          time: getWaTime(),
        },
      ]);
    }
  };

  const status = estadoConfig[waEstado] || estadoConfig.DESCONECTADO;

  if (!sriClient.isAuthenticated()) {
    return (
      <div className="bg-aviso-pale border border-brand-amber/40 text-aviso text-sm rounded-xl px-4 py-3">
        Inicia sesión para configurar acceso móvil y WhatsApp.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {actionMsg && (
        <div className="bg-info-pale border border-brand-sky/25 text-info text-sm rounded-xl px-4 py-3">
          {actionMsg}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-5">
        <div className="flex flex-col gap-5">
          {/* Acceso móvil */}
          <section className="bg-card border border-brand-gray-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-brand-gray-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-bold text-brand-gray-700 uppercase tracking-wide">
                  Acceso móvil
                </h3>
                <p className="text-[11px] text-brand-gray-500 mt-0.5">
                  Escanea el QR para iniciar sesión en tu celular sin contraseña.
                </p>
              </div>
            </div>
            <div className="p-5 flex flex-col sm:flex-row gap-5 items-center">
              <div className="flex-1 text-sm text-brand-gray-600 space-y-2">
                <p>
                  El código sirve una sola vez y vence en 10 minutos. No lo compartas: abre tu sesión en el celular.
                </p>
                {mobileUrl && (
                  <p className="text-[11px] font-mono text-brand-gray-500 bg-brand-gray-50 border border-brand-gray-100 rounded-lg px-3 py-2 break-all">
                    {mobileUrl}
                  </p>
                )}
              </div>
              <div className="tema-claro shrink-0 bg-white border border-brand-gray-200 rounded-xl p-3">
                {loadingMobile ? (
                  <div className="w-40 h-40 flex items-center justify-center text-xs text-brand-gray-500">
                    Generando QR…
                  </div>
                ) : mobileQr ? (
                  <img src={mobileQr} alt="QR acceso móvil" className="w-40 h-40 block" />
                ) : (
                  <div className="w-40 h-40 flex items-center justify-center text-xs text-brand-gray-500 text-center px-3">
                    No se pudo generar el QR
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* WhatsApp */}
          <section className="bg-card border border-brand-gray-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-brand-gray-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-bold text-brand-gray-700 uppercase tracking-wide">
                  WhatsApp
                </h3>
                <p className="text-[11px] text-brand-gray-500 mt-0.5">
                  Recibe en tu celular los avisos de la empresa seleccionada.
                </p>
              </div>
              <span className={`text-[10px] font-bold uppercase px-2.5 py-1 rounded-full shrink-0 ${status.bg} ${status.color}`}>
                {status.label}
              </span>
            </div>

            <div className="p-5">
              <div className="flex flex-col gap-4">
                {!permitido && waEstado !== "CONECTADO" && (
                  <p className="text-sm text-brand-gray-600">ATI Básico no incluye notificaciones por WhatsApp.</p>
                )}

                {!servicioDisponible && waEstado !== "DESCONECTADO" && (
                  <p className="text-sm text-aviso bg-aviso-pale border border-brand-amber/40 rounded-xl px-4 py-3">
                    El servicio de WhatsApp no responde. No recibirás avisos hasta que se recupere.
                  </p>
                )}

                {permitido && waEstado === "DESCONECTADO" && (
                  <div className="flex flex-col items-start gap-3">
                    <p className="text-sm text-brand-gray-600">
                      Vincula el WhatsApp de esta empresa con un código QR, igual que en WhatsApp Web. Después podrás elegir si los avisos llegan a otro número, a un grupo o a un canal.
                    </p>
                    <button
                      type="button"
                      onClick={handleConnectWa}
                      disabled={loadingWa}
                      className="bg-brand-red hover:bg-brand-red-bright text-white text-sm font-semibold px-4 py-2 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      Generar código QR
                    </button>
                  </div>
                )}

                {permitido && waEstado === "VINCULANDO" && (
                  <div className="flex flex-col sm:flex-row gap-5 items-center">
                    <div className="flex-1 flex flex-col gap-3 text-sm text-brand-gray-600">
                      <ol className="list-decimal pl-5 space-y-1.5">
                        <li>Abre WhatsApp en el celular de la empresa.</li>
                        <li>Entra en Ajustes → Dispositivos vinculados.</li>
                        <li>Elige Vincular un dispositivo y escanea el código.</li>
                      </ol>
                      <p className="text-[11px] text-brand-gray-500">El código se renueva solo. Deja esta página abierta hasta terminar.</p>
                      <button
                        type="button"
                        onClick={confirmDisconnectWa}
                        disabled={loadingWa}
                        className="self-start text-xs font-semibold text-brand-gray-600 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        Cancelar vinculación
                      </button>
                    </div>
                    <div className="tema-claro bg-white p-3 rounded-xl border border-brand-gray-200 shrink-0">
                      {waQr ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={waQr} alt="Código QR para vincular WhatsApp" className="w-56 h-56 block" />
                      ) : (
                        <div role="status" className="w-56 h-56 flex items-center justify-center text-xs text-brand-gray-500 text-center px-3">
                          Preparando el código QR…
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {waEstado === "CONECTADO" && (
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center justify-between bg-success-pale border border-success-light/40 rounded-xl px-4 py-3">
                      <div>
                        <p className="text-[10px] text-success font-semibold uppercase">Número vinculado</p>
                        <p className="text-sm font-bold text-success font-mono mt-0.5">{waNumero}</p>
                      </div>
                    </div>

                    {!canalActivo && (
                      <p className="text-sm text-aviso bg-aviso-pale border border-brand-amber/40 rounded-xl px-4 py-3">
                        El canal WhatsApp está apagado: no recibirás avisos hasta que lo actives en la pestaña Notificaciones.
                      </p>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        guardarSeleccion();
                      }}
                      className="flex flex-col gap-3 border-t border-brand-gray-100 pt-3"
                    >
                      <fieldset className="flex flex-col gap-2">
                        <legend className="text-[11px] font-semibold text-brand-gray-500 uppercase mb-2">
                          Dónde recibir los avisos
                        </legend>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {opcionesDestino.map((opcion) => (
                            <label
                              key={opcion.tipo}
                              className={`text-center text-sm font-semibold px-3 py-2 rounded-lg border cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-red/30 ${
                                tipoSel === opcion.tipo
                                  ? "border-brand-red bg-brand-red/5 text-acento"
                                  : "border-brand-gray-200 text-brand-gray-600 hover:bg-brand-gray-50"
                              }`}
                            >
                              <input
                                type="radio"
                                name="wa-tipo-destino"
                                value={opcion.tipo}
                                checked={tipoSel === opcion.tipo}
                                onChange={() => {
                                  setTipoSel(opcion.tipo);
                                  setDestinoError(null);
                                  if (opcion.tipo === "grupo" || opcion.tipo === "canal") {
                                    setChatSel(tipoGuardado === opcion.tipo ? destinoGuardado : "");
                                  }
                                }}
                                className="sr-only"
                              />
                              {opcion.label}
                            </label>
                          ))}
                        </div>
                      </fieldset>

                      {tipoSel === "numero" && (
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="wa-destino" className="text-xs font-semibold text-brand-gray-600">
                            Número que recibe los avisos
                          </label>
                          <input
                            id="wa-destino"
                            type="tel"
                            autoComplete="off"
                            placeholder="09XXXXXXXX"
                            value={destino}
                            onChange={(e) => {
                              setDestino(e.target.value);
                              setDestinoError(null);
                            }}
                            aria-invalid={!!destinoError}
                            aria-describedby={destinoError ? "wa-destino-error wa-destino-ayuda" : "wa-destino-ayuda"}
                            className="min-w-0 border border-brand-gray-200 rounded-lg px-3 py-2 text-sm text-brand-gray-700 focus:border-brand-red focus:outline-none focus:ring-2 focus:ring-brand-red/20"
                          />
                        </div>
                      )}

                      {(tipoSel === "grupo" || tipoSel === "canal") && (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="wa-chat" className="text-xs font-semibold text-brand-gray-600">
                              {tipoSel === "grupo" ? "Grupo del número vinculado" : "Canal del número vinculado"}
                            </label>
                            <button
                              type="button"
                              onClick={cargarListas}
                              disabled={cargandoListas}
                              className="text-xs font-semibold text-brand-gray-600 hover:underline cursor-pointer disabled:opacity-50"
                            >
                              {cargandoListas ? "Actualizando…" : "Actualizar lista"}
                            </button>
                          </div>
                          {listasError ? (
                            <p role="alert" className="text-xs text-acento">{listasError}</p>
                          ) : !listas && cargandoListas ? (
                            <p role="status" className="text-xs text-brand-gray-500">
                              {tipoSel === "grupo" ? "Leyendo los grupos de tu WhatsApp…" : "Leyendo los canales de tu WhatsApp…"}
                            </p>
                          ) : listas && chatsOpciones.length === 0 ? (
                            <p className="text-xs text-brand-gray-500">
                              {tipoSel === "grupo"
                                ? "El número vinculado no está en grupos donde pueda escribir. Agrégalo a un grupo (o hazlo administrador si solo escriben los administradores) y actualiza la lista."
                                : "El número vinculado no administra ningún canal. Crea uno en WhatsApp o pide que lo hagan administrador, y actualiza la lista."}
                            </p>
                          ) : listas ? (
                            <select
                              id="wa-chat"
                              value={chatSel}
                              onChange={(e) => {
                                setChatSel(e.target.value);
                                setDestinoError(null);
                              }}
                              aria-invalid={!!destinoError}
                              aria-describedby={destinoError ? "wa-destino-error wa-destino-ayuda" : "wa-destino-ayuda"}
                              className="min-w-0 border border-brand-gray-200 rounded-lg px-3 py-2 text-sm text-brand-gray-700 bg-card focus:border-brand-red focus:outline-none focus:ring-2 focus:ring-brand-red/20"
                            >
                              <option value="" disabled>
                                {tipoSel === "grupo" ? "Elige un grupo" : "Elige un canal"}
                              </option>
                              {chatsOpciones.map((chat) => (
                                <option key={chat.id} value={chat.id}>{chat.nombre}</option>
                              ))}
                            </select>
                          ) : null}
                        </div>
                      )}

                      {destinoError && (
                        <p id="wa-destino-error" role="alert" className="text-xs text-acento">{destinoError}</p>
                      )}
                      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
                        <p id="wa-destino-ayuda" className="text-xs text-brand-gray-500">{resumenDestino}</p>
                        <button
                          type="submit"
                          disabled={guardandoDestino || sinCambios}
                          className="shrink-0 border border-brand-gray-200 text-brand-gray-700 text-sm font-semibold px-4 py-2 rounded-lg hover:bg-brand-gray-50 cursor-pointer disabled:opacity-50 disabled:cursor-default"
                        >
                          {guardandoDestino ? "Guardando…" : "Guardar destino"}
                        </button>
                      </div>
                    </form>

                    <fieldset className="flex flex-col gap-2.5 border-t border-brand-gray-100 pt-3">
                      <legend className="text-[11px] font-semibold text-brand-gray-500 uppercase mb-2.5">Qué avisos recibir</legend>
                      {avisos.map((aviso) => (
                        <label
                          key={aviso.codigo}
                          className={`flex items-start gap-2.5 text-sm ${aviso.incluido ? "text-brand-gray-700 cursor-pointer" : "text-brand-gray-500 cursor-not-allowed"}`}
                        >
                          <input
                            type="checkbox"
                            checked={aviso.incluido && aviso.activo}
                            disabled={!aviso.incluido || guardandoAvisos}
                            onChange={(e) => cambiarAviso(aviso.codigo, e.target.checked)}
                            aria-describedby={`wa-aviso-${aviso.codigo}`}
                            className="accent-brand-red mt-0.5 shrink-0"
                          />
                          <span className="flex flex-col gap-0.5 min-w-0">
                            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                              {aviso.nombre}
                              {!aviso.incluido && (
                                <span className="text-[10px] font-semibold uppercase bg-brand-gray-100 text-brand-gray-500 px-1.5 py-0.5 rounded">
                                  {aviso.disponibleEn ? `Con ${aviso.disponibleEn}` : "No incluido"}
                                </span>
                              )}
                            </span>
                            <span id={`wa-aviso-${aviso.codigo}`} className="text-xs text-brand-gray-500">{aviso.detalle}</span>
                          </span>
                        </label>
                      ))}
                    </fieldset>

                    {topeDiario > 0 && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const n = Number(limiteTexto);
                          if (!limiteTexto.trim()) return guardarLimite(null);
                          if (!Number.isInteger(n) || n < 1 || n > topeDiario) {
                            setLimiteError(`Elige entre 1 y ${topeDiario} avisos al día.`);
                            return;
                          }
                          guardarLimite(n);
                        }}
                        className="flex flex-col gap-1.5 border-t border-brand-gray-100 pt-3"
                      >
                        <label htmlFor="wa-limite" className="text-[11px] font-semibold text-brand-gray-500 uppercase">
                          Máximo de avisos al día
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            id="wa-limite"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={topeDiario}
                            step={1}
                            placeholder={`${topeDiario} (tope del plan)`}
                            value={limiteTexto}
                            onChange={(e) => {
                              setLimiteTexto(e.target.value);
                              setLimiteError(null);
                            }}
                            aria-invalid={!!limiteError}
                            aria-describedby={limiteError ? "wa-limite-error wa-limite-ayuda" : "wa-limite-ayuda"}
                            className="w-full sm:w-44 border border-brand-gray-200 rounded-lg px-3 py-2 text-sm text-brand-gray-700 tabular-nums focus:border-brand-red focus:outline-none focus:ring-2 focus:ring-brand-red/20"
                          />
                          <button
                            type="submit"
                            disabled={guardandoLimite || limiteTexto.trim() === (limiteDiario ? String(limiteDiario) : "")}
                            className="border border-brand-gray-200 text-brand-gray-700 text-sm font-semibold px-4 py-2 rounded-lg hover:bg-brand-gray-50 cursor-pointer disabled:opacity-50 disabled:cursor-default"
                          >
                            {guardandoLimite ? "Guardando…" : "Guardar límite"}
                          </button>
                        </div>
                        {limiteError && (
                          <p id="wa-limite-error" role="alert" className="text-xs text-acento">{limiteError}</p>
                        )}
                        <p id="wa-limite-ayuda" className="text-xs text-brand-gray-500">
                          Tu plan permite hasta {topeDiario} al día{cupoMensual ? ` y ${cupoMensual} al mes` : ""}. Al llegar al límite, los demás avisos del día no salen por WhatsApp, pero siguen en Notificaciones.
                          {uso && ` Hoy van ${uso.empresaHoy} de ${limiteEfectivo} en esta empresa${cupoMensual ? `; este mes, ${uso.cuentaMes} de ${cupoMensual}` : ""}.`}
                        </p>
                        {limiteDiario !== null && (
                          <button
                            type="button"
                            onClick={() => guardarLimite(null)}
                            disabled={guardandoLimite}
                            className="self-start text-xs font-semibold text-brand-gray-600 hover:underline cursor-pointer disabled:opacity-50"
                          >
                            Usar el tope del plan
                          </button>
                        )}
                      </form>
                    )}

                    <div className="flex gap-2 flex-wrap">
                      <button
                        onClick={handleSendTestNotification}
                        className="flex-1 min-w-[140px] border border-brand-gray-200 text-brand-gray-700 text-sm font-semibold px-4 py-2 rounded-lg hover:bg-brand-gray-50 cursor-pointer"
                      >
                        Enviar prueba
                      </button>
                      <button
                        onClick={handleDisconnectWa}
                        disabled={loadingWa}
                        className="border border-brand-red-pale text-acento text-sm font-semibold px-4 py-2 rounded-lg hover:bg-brand-red-subtle cursor-pointer disabled:opacity-50"
                      >
                        Desvincular
                      </button>
                    </div>
                  </div>
                )}
              </div>

            </div>
          </section>
        </div>

        {/* Vista previa chat */}
        <section className="bg-card border border-brand-gray-200 rounded-xl overflow-hidden flex flex-col h-fit xl:sticky xl:top-6">
          <div className="px-4 py-3 border-b border-brand-gray-100 bg-[#075e54] text-white">
            <p className="text-xs font-bold">Asistente IA</p>
            <p className="text-[10px] text-white/70">Prueba el asistente aquí. No responde por WhatsApp.</p>
          </div>
          <div
            ref={waBodyRef}
            className="flex-1 min-h-[280px] max-h-[360px] overflow-y-auto px-3 py-3 flex flex-col gap-2 bg-[#e5ddd5] tema-claro"
          >
            {waMessages.length === 0 && !waTyping && (
              <div className="self-center text-center text-[11px] text-brand-gray-700 px-4 py-8">
                Envía un mensaje o una notificación de prueba para iniciar la conversación.
              </div>
            )}
            {waMessages.map((msg) => {
              const isIn = msg.sender === "in";
              return (
                <div
                  key={msg.id}
                  className={`max-w-[90%] px-2.5 py-1.5 rounded-lg text-xs leading-relaxed shadow-sm ${
                    isIn
                      ? "self-start bg-card rounded-tl-none text-brand-gray-800"
                      : "self-end bg-[#dcf8c6] rounded-tr-none text-brand-gray-800"
                  }`}
                >
                  {msg.html ? (
                    <div
                      className="[&>strong]:font-bold"
                      dangerouslySetInnerHTML={{ __html: sanitizeHtml(msg.html) }}
                    />
                  ) : (
                    msg.text
                  )}
                  <span className="text-[9px] text-brand-gray-500 float-right ml-2 mt-1">{msg.time}</span>
                </div>
              );
            })}
            {waTyping && (
              <div className="self-start bg-card rounded-lg px-3 py-2 text-xs text-brand-gray-500">
                escribiendo…
              </div>
            )}
            {showQuickReplies && !waTyping && (
              <div className="flex flex-col gap-1.5 mt-1">
                {["¿Cuánto debo pagar de IVA?", "¿Cuáles son mis obligaciones?"].map((q) => (
                  <button
                    key={q}
                    onClick={() => handleWaSend(q)}
                    className="bg-card hover:bg-brand-gray-50 text-[#075e54] text-[11px] font-semibold py-2 rounded-lg border border-brand-gray-200 cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="p-2 border-t border-brand-gray-100 flex gap-2 bg-card">
            <input
              className="flex-1 border border-brand-gray-200 rounded-full px-3 py-2 text-xs outline-none focus:border-brand-red"
              placeholder="Escribe al asistente…"
              value={waInput}
              onChange={(e) => setWaInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleWaSend(waInput)}
            />
            <button
              onClick={() => handleWaSend(waInput)}
              className="w-9 h-9 rounded-full bg-[#25d366] text-white flex items-center justify-center cursor-pointer hover:bg-[#1ebd59] shrink-0"
            >
              <Send className="w-3.5 h-3.5" strokeWidth={2.5} />
            </button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={showDisconnectConfirm}
        title="Desvincular WhatsApp"
        message="¿Desvincular WhatsApp de este emisor?"
        confirmLabel="Desvincular"
        variant="danger"
        loading={loadingWa}
        onConfirm={confirmDisconnectWa}
        onCancel={() => setShowDisconnectConfirm(false)}
      />
    </div>
  );
}
