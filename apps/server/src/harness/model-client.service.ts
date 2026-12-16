import { Injectable } from '@nestjs/common';

export interface ModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ModelCallInput {
  /** Tên biến môi trường chứa tên model, KHÔNG phải tên model hay key. */
  modelVar: string;
  messages: ModelMessage[];
  maxTokens: number;
  temperature?: number;
}

export interface ModelCallResult {
  content: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  estimatedTokens: boolean;
}

export class ModelUnavailableError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil((text || '').length / 4));
}

/**
 * Client gọi FreeLLMAPI (OpenAI-compatible). Key và model chỉ đọc từ biến môi trường.
 * Không log key/model value; chỉ báo tên biến khi thiếu cấu hình.
 */
@Injectable()
export class ModelClientService {
  async call(input: ModelCallInput): Promise<ModelCallResult> {
    const modelName = (process.env[input.modelVar] || '').trim();
    if (!modelName) {
      throw new ModelUnavailableError('MODEL_NOT_CONFIGURED', `Chưa cấu hình biến môi trường ${input.modelVar}`);
    }
    const baseUrl = (process.env.FREELLM_API_BASE || 'http://127.0.0.1:31415/v1').replace(/\/$/, '');
    const apiKey = process.env.FREELLM_API_KEY || '';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: modelName,
          messages: input.messages,
          temperature: input.temperature ?? 0.6,
          max_tokens: input.maxTokens,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      throw new ModelUnavailableError('MODEL_UNAVAILABLE', `Không gọi được model: ${(err as Error).name}`);
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 429) {
      throw new ModelUnavailableError('MODEL_RATE_LIMITED', 'Model đang giới hạn tần suất (429)');
    }
    if (!response.ok) {
      throw new ModelUnavailableError('MODEL_HTTP_ERROR', `Model trả lỗi HTTP ${response.status}`);
    }

    let data: any;
    try {
      data = await response.json();
    } catch {
      throw new ModelUnavailableError('MODEL_BAD_RESPONSE', 'Model trả về dữ liệu không phải JSON');
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new ModelUnavailableError('MODEL_EMPTY_RESPONSE', 'Model trả về nội dung rỗng');
    }

    const promptText = input.messages.map((m) => m.content).join('\n');
    const usage = data?.usage;
    const hasRealUsage =
      usage && Number.isFinite(usage.prompt_tokens) && Number.isFinite(usage.completion_tokens);
    const tokensIn = hasRealUsage ? Number(usage.prompt_tokens) : estimateTokens(promptText);
    const tokensOut = hasRealUsage ? Number(usage.completion_tokens) : estimateTokens(content);

    return {
      content: content.trim(),
      model: typeof data?.model === 'string' && data.model ? data.model : modelName,
      tokensIn,
      tokensOut,
      estimatedTokens: !hasRealUsage,
    };
  }
}
