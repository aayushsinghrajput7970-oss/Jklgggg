import {
  COST_ESTIMATES_USD,
  gatewayPolicy,
  isServerPaidEnvEnabled,
  type PaidServiceKey,
} from './gatewayPolicy.ts';

export type ProviderId =
  | 'gemini'
  | 'huggingface'
  | 'browser_local';

export interface ProviderDescriptor {
  id: ProviderId;
  name: string;
  envVarName: string | null;
  configured: boolean;
  tier: 'free_first' | 'free_byo' | 'paid_gated' | 'local';
  modalities: Array<'chat' | 'voice' | 'image' | 'video' | 'audio'>;
  paidServiceKey?: PaidServiceKey;
  ownerApproved: boolean;
  serverPaidEnabled: boolean;
  status: 'active' | 'unconfigured' | 'approval_required' | 'paid_env_disabled';
  note: string;
}

export interface GatewayModelCatalogEntry {
  id: string;
  provider: ProviderId;
  label: string;
  modality: 'chat' | 'voice' | 'image' | 'video' | 'audio';
  tier: 'free' | 'paid';
  paidServiceKey?: PaidServiceKey;
  estimatedCostUsd: number;
  costUnit: string;
  configured: boolean;
  enabledByOwner: boolean;
  paidApproved: boolean;
  readyToRun: boolean;
  status: string;
  latencyMs: number | null;
}

export function isProviderKeyConfigured(provider: ProviderId): boolean {
  switch (provider) {
    case 'gemini':
      return Boolean(process.env.GEMINI_API_KEY?.trim());
    case 'huggingface':
      return Boolean(process.env.HUGGINGFACE_API_TOKEN?.trim());
    case 'browser_local':
      return true;
  }
}

export function getProvidersSnapshot(): ProviderDescriptor[] {
  const paidEnv = isServerPaidEnvEnabled();

  const geminiConfigured = isProviderKeyConfigured('gemini');
  const hfConfigured = isProviderKeyConfigured('huggingface');

  return [
    {
      id: 'gemini',
      name: 'Google Gemini (Free-First Primary)',
      envVarName: 'GEMINI_API_KEY',
      configured: geminiConfigured,
      tier: 'free_first',
      modalities: ['chat', 'voice', 'audio', 'image', 'video'],
      ownerApproved: true,
      serverPaidEnabled: paidEnv,
      status: geminiConfigured ? 'active' : 'unconfigured',
      note: geminiConfigured
        ? 'Powers Free-First Chat, Live Voice/Video Call, Neural TTS, Transcription, Research & Coding.'
        : 'Set GEMINI_API_KEY in server environment secrets.',
    },
    {
      id: 'huggingface',
      name: 'Hugging Face Inference (Optional Free Image)',
      envVarName: 'HUGGINGFACE_API_TOKEN',
      configured: hfConfigured,
      tier: 'free_byo',
      modalities: ['image'],
      ownerApproved: true,
      serverPaidEnabled: paidEnv,
      status: hfConfigured ? 'active' : 'unconfigured',
      note: hfConfigured
        ? 'Active for FLUX.1 Schnell queued image generation.'
        : 'Not required. Optional free-tier token only if you want FLUX.1 cloud image jobs; Canvas studio works locally.',
    },
    {
      id: 'browser_local',
      name: 'Browser Canvas / Web Audio / Web Speech',
      envVarName: null,
      configured: true,
      tier: 'local',
      modalities: ['voice', 'image', 'video', 'audio'],
      ownerApproved: true,
      serverPaidEnabled: true,
      status: 'active',
      note: 'Always available zero-cost client engine: Canvas BG Remove, WebM Motion Exporter, Web Audio SFX, Web Speech.',
    },
  ];
}

export function buildFullModelCatalog(
  geminiModelStatuses: Array<{ modelId: string; status: string; latencyMs: number | null }>
): GatewayModelCatalogEntry[] {
  const paidEnv = isServerPaidEnvEnabled();
  const geminiStatusMap = new Map(geminiModelStatuses.map((m) => [m.modelId, m]));
  const disabledSet = new Set(gatewayPolicy.disabledModels);

  const defs: Array<{
    id: string;
    provider: ProviderId;
    label: string;
    modality: GatewayModelCatalogEntry['modality'];
    tier: 'free' | 'paid';
    paidServiceKey?: PaidServiceKey;
  }> = [
    { id: 'gemini-4-hydrogen', provider: 'gemini', label: 'Gemini 4 Hydrogen (Free)', modality: 'chat', tier: 'free' },
    { id: 'gemini-3.1-flash-lite', provider: 'gemini', label: 'Gemini 3.1 Flash Lite (Fast)', modality: 'chat', tier: 'free' },
    { id: 'gemini-3.8-live', provider: 'gemini', label: 'Gemini 3.8 Live (Voice & Video)', modality: 'voice', tier: 'free' },
    { id: 'gemini-3.8-flash-lite-tts', provider: 'gemini', label: 'Gemini 3.8 Flash Lite TTS', modality: 'audio', tier: 'free' },
    { id: 'gemini-3.8-flash-tts', provider: 'gemini', label: 'Gemini 3.8 Flash TTS (Dual Speaker)', modality: 'audio', tier: 'free' },
    { id: 'gemini-3.5-transcribe', provider: 'gemini', label: 'Gemini 3.5 Transcribe (STT)', modality: 'audio', tier: 'free' },
    { id: 'hf-flux-schnell', provider: 'huggingface', label: 'Hugging Face FLUX.1 Schnell', modality: 'image', tier: 'free' },
    {
      id: 'gemini-3.1-flash-lite-image',
      provider: 'gemini',
      label: 'Gemini 3.1 Flash Lite Image',
      modality: 'image',
      tier: 'paid',
      paidServiceKey: 'imageGen',
    },
    {
      id: 'gemini-nano-banana-2.1',
      provider: 'gemini',
      label: 'Gemini Nano Banana 2.1 (1K-4K)',
      modality: 'image',
      tier: 'paid',
      paidServiceKey: 'imageGen',
    },
    {
      id: 'gemini-omni-1.2-flash',
      provider: 'gemini',
      label: 'Gemini Omni 1.2 Flash (Video)',
      modality: 'video',
      tier: 'paid',
      paidServiceKey: 'videoGen',
    },
    {
      id: 'lyria-3-clip-preview',
      provider: 'gemini',
      label: 'Lyria 3 Clip (30s Music)',
      modality: 'audio',
      tier: 'paid',
      paidServiceKey: 'musicGen',
    },
    {
      id: 'lyria-3-pro-preview',
      provider: 'gemini',
      label: 'Lyria 3 Pro (Full Track)',
      modality: 'audio',
      tier: 'paid',
      paidServiceKey: 'musicGen',
    },
    {
      id: 'gemini-4-neon',
      provider: 'gemini',
      label: 'Gemini 4 Neon (Paid Pro)',
      modality: 'chat',
      tier: 'paid',
      paidServiceKey: 'proReasoning',
    },
    {
      id: 'gemini-4-carbon',
      provider: 'gemini',
      label: 'Gemini 4 Carbon (Deep Reasoning)',
      modality: 'chat',
      tier: 'paid',
      paidServiceKey: 'proReasoning',
    },
  ];

  return defs.map((d) => {
    const configured = isProviderKeyConfigured(d.provider);
    const enabledByOwner = !disabledSet.has(d.id);
    const paidApproved = d.tier === 'free' || (paidEnv && Boolean(d.paidServiceKey && gatewayPolicy.paidServices[d.paidServiceKey]));
    const costSpec = COST_ESTIMATES_USD[d.id];
    const gStat = geminiStatusMap.get(d.id);
    const readyToRun =
      configured &&
      enabledByOwner &&
      paidApproved &&
      gStat?.status !== 'quota_exhausted' &&
      gStat?.status !== 'error';

    let status = gStat?.status ?? (configured ? 'available' : 'unconfigured');
    if (!enabledByOwner) status = 'disabled_by_owner';
    else if (d.tier === 'paid' && !paidEnv) status = 'paid_env_disabled';
    else if (d.tier === 'paid' && !paidApproved) status = 'approval_required';

    return {
      id: d.id,
      provider: d.provider,
      label: d.label,
      modality: d.modality,
      tier: d.tier,
      paidServiceKey: d.paidServiceKey,
      estimatedCostUsd: costSpec?.estimatedUsd ?? 0,
      costUnit: costSpec?.unit ?? 'per request',
      configured,
      enabledByOwner,
      paidApproved,
      readyToRun,
      status,
      latencyMs: gStat?.latencyMs ?? null,
    };
  });
}
