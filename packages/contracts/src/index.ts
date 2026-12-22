/** Contratos públicos da API. Nunca incluir modelos internos ou segredos. */
export type HealthResponse = { status: "ok" };
export type ReadinessResponse = { status: "ready" | "unavailable" };

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  disabled: boolean;
  createdAt: string;
};
export type CurrentUserResponse = { user: UserSummary };

/** "O que ela sabe": response = responder quase com estas palavras; knowledge = usar como informação. */
export type ContentKind = "response" | "knowledge";
export type ResponseTemplateInput = {
  title: string;
  category: string;
  kind: ContentKind;
  questionExamples: string[];
  answer: string;
  variations: string[];
  /** Usar no atendimento. Salvar com true coloca o item em uso na hora. */
  isActive: boolean;
};
export type ResponseTemplate = ResponseTemplateInput & {
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
};
export type ResponseTemplateSummary = Pick<ResponseTemplate,
  "id" | "title" | "category" | "kind" | "isActive" | "revision" | "updatedAt">;
export type ResponseTemplateResponse = { response: ResponseTemplate };
export type ResponseTemplatesResponse = {
  items: ResponseTemplateSummary[];
  total: number;
  page: number;
  pageSize: number;
  categories: string[];
};
export type UpdateResponseTemplateInput = Partial<ResponseTemplateInput> & { revision: number };

/**
 * Formato das versões imutáveis (schemaVersion 1), anterior à lista única: os itens
 * continuam separados por uso e reviewStatus só distingue versões antigas.
 */
export type ResponseReviewStatus = "draft" | "needs_review" | "reviewed";
type SnapshotItem = { id: string; title: string; category: string; reviewStatus: ResponseReviewStatus; isActive: boolean; revision: number; createdAt: string; updatedAt: string };
export type SnapshotResponse = SnapshotItem & { questionExamples: string[]; answer: string; variations: string[] };
export type SnapshotKnowledge = SnapshotItem & { content: string; questionExamples?: string[] };
export type AssistantSettingsInput = {
  displayName: string;
  introduction: string;
  tone: string;
  boundaries: string;
  handoffTriggers: string[];
  handoffMessage: string;
  schedulingInstructions: string;
};
export type AssistantSettings = AssistantSettingsInput & {
  id: "clinic";
  revision: number;
  createdAt: string;
  updatedAt: string;
};
export type AssistantSettingsResponse = { settings: AssistantSettings | null };
export type AssistantPromptPreviewResponse = { instructions: string };

export type AssistantBehaviorRule = {
  id: string; text: string; isActive: boolean; revision: number;
  origin: "manual" | "simulator"; sourceSimulationId: string | null; sourceMessageIndex: number | null;
  createdAt: string; updatedAt: string;
};
export type BehaviorRuleCreateInput = { text: string; requestId: string; source?: { simulationId: string; messageIndex: number } };
export type BehaviorRuleUpdateInput = { revision: number; text?: string; isActive?: boolean };
export type BehaviorRuleResponse = { rule: AssistantBehaviorRule };
export type BehaviorRulesResponse = { items: AssistantBehaviorRule[] };
// Ausente em snapshots históricos: equivale a nenhuma regra, sem alterar seu fingerprint.
export type ContentSnapshot = { schemaVersion: 1; responses: SnapshotResponse[]; knowledge: SnapshotKnowledge[]; assistant: AssistantSettings | null; behaviorRules?: AssistantBehaviorRule[] };
export type ContentVersionSummary = { id: string; number: number; fingerprint: string; note: string; actorId: string; restoredFrom: string | null; createdAt: string };
export type ContentVersion = ContentVersionSummary & { snapshot: ContentSnapshot };
export type ContentDraftResponse = { snapshot: ContentSnapshot; fingerprint: string; issues: string[]; activeVersionId: string | null };
export type ContentVersionsResponse = { items: ContentVersionSummary[]; total: number; page: number; pageSize: number; activeVersionId: string | null };
/** Estado real da conexão WhatsApp; testMode indica se há números de teste cadastrados. */
// Gasto e uso do mês informados pela própria OpenAI (organização inteira). Saldo restante não tem API pública.
export type OpenAiUsageResponse = { state: "unconfigured" | "available" | "unavailable"; periodStart: string | null; costUsd: number | null; inputTokens: number | null; outputTokens: number | null; requests: number | null; checkedAt: string | null };
export type WhatsappStatusResponse = { mode?: "off" | "test" | "all" | "paused"; provider: "evolution" | null; state: "connected" | "connecting" | "disconnected" | "unavailable"; numberEnding: string | null; testMode: boolean };
/** QR Code em PNG (data URL) para ler no celular; nulo enquanto a Evolution prepara o código. */
export type WhatsappPairingResponse = { state: "connected" | "waiting"; qrCode: string | null };
/** Configuração de aviso e retomada, sem dados dos pacientes. */
export type HandoffsResponse = { resumeMinutes: number; pauseEnabled: boolean; alertPhone: string | null };
/** Resposta ao n8n: alert é o aviso para o número da doutora; handoff encerra o histórico curto. */
export type WhatsappAlert = { id: string; number: string; text: string };
export type WhatsappReplyResponse = { action: "ignore"; alert?: WhatsappAlert } | { action: "reply"; text: string; versionId: string | null; handoff?: true; alert?: WhatsappAlert };
export type AiStatusResponse = { available: boolean; model: string | null; whatsappEnabled: false; simulationCalendar?: boolean };
export type SimulationAdjustment = {
  id: string; simulationId: string | null; messageIndex: number; target: "response" | "assistant";
  responseId: string | null; baseRevision: number; baseText: string; instruction: string;
  proposedText: string | null; status: "generating" | "ready" | "failed" | "applied";
  createdAt: string; appliedAt: string | null;
};
export type SimulationAdjustmentResponse = { adjustment: SimulationAdjustment };
/** Leitura de serviço: somente a versão ativa, sem metadados editoriais ou de conta. */
export type AutomationContentResponse = {
  version: { id: string; number: number; fingerprint: string; createdAt: string };
  content: {
    schemaVersion: 1;
    responses: (Pick<ResponseTemplateInput, "title" | "category" | "questionExamples" | "answer" | "variations"> & { id: string })[];
    knowledge: { id: string; title: string; category: string; questionExamples: string[]; content: string }[];
    assistant: AssistantSettingsInput;
    behaviorRules: Pick<AssistantBehaviorRule, "id" | "text" | "revision">[];
  };
};
export type SimulationMessage = { role: "user" | "assistant"; content: string; requestId?: string; calendarConfirmation?: { name: string; timeZone: string }; sources?: { id: string; title: string; kind: ContentKind }[]; /** Presente quando a conversa passa para a doutora. */ handoff?: { reason: string; /** Só a doutora é avisada: o paciente não é informado e a assistente continua. */ silent?: true } };
export type Simulation = { id: string; mode: "demo" | "openai"; versionId: string | null; fingerprint: string; messages: SimulationMessage[]; revision: number; createdAt: string; updatedAt: string };
export type SimulationResponse = { simulation: Simulation };
export type SimulationsResponse = { items: Simulation[] };
export type VariationsResponse = { suggestions: string[]; revision: number };

export type CalendarChoice = { id: string; name: string; timeZone: string; primary: boolean };
export type CalendarStatus = { configured: boolean; connected: boolean; needsReconnect: boolean; email: string | null; calendar: CalendarChoice | null; revision: number; generation: string | null; redirectUri: string };
export type AppointmentStatus = "waiting" | "confirmed" | "cancelled" | "no_show";
export type AppointmentStatusIssue = "missing" | "invalid" | "schedule_changed" | "event_mismatch";
export type Appointment = { id: string; etag: string; title: string; notes: string; start: string; end: string; allDay: boolean; recurring: boolean; editable: boolean; transparent: boolean; whatsappLinked?: boolean; appointmentStatus: AppointmentStatus | null; statusUpdatedAt: string | null; statusSource: "panel" | null; statusIssue: AppointmentStatusIssue | null };
export type CalendarEventsResponse = { items: Appointment[]; timeZone: string; calendarId: string; connectionRevision: number; fetchedAt: string };
export type AppointmentInput = { title: string; notes: string; startLocal: string; endLocal: string; appointmentStatus?: AppointmentStatus | null };

export type AutomationOperation = "availability" | "list" | "book" | "confirm" | "reschedule" | "cancel" | "handoff";
export type AutomationCommandRef = {
  protocolVersion: 1;
  runId: string;
  commandId: string;
  operation: AutomationOperation | "direct";
  phase: "read" | "prepare" | "commit" | "handoff" | "direct";
};
export type AutomationOutcome = "success" | "missing" | "conflict" | "empty" | "handoff" | "stale";
export type AutomationPlan = AutomationCommandRef | {operation:"ignore"|"deliver";runId:string};
