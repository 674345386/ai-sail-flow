export const MAX_IN_PLACE_RETRIES = 2;

export type FailureDiagnostic = {
  title: string;
  explanation: string;
  suggestion: string;
  retryable: boolean;
  raw?: string;
};

/**
 * Translates raw network / HTTP / provider errors into user-facing root-cause diagnostics.
 */
export function diagnoseFailureReason(rawError?: string): FailureDiagnostic {
  const raw = (rawError || '').trim();
  if (!raw) {
    return {
      title: '生成未完成',
      explanation: '上游生成服务未返回有效结果，可能存在瞬时波动或任务中断。',
      suggestion: `可直接原地重试（单节点最多 ${MAX_IN_PLACE_RETRIES} 次），或调整提示词与参数后再试。`,
      retryable: true,
    };
  }

  if (raw.includes('结果待核对')) {
    return {
      title: '请求结果待核对',
      explanation: '图片服务可能已受理请求，目前还无法确认最终结果。',
      suggestion: '请先核对原任务，避免重新提交产生重复费用。',
      retryable: false,
      raw,
    };
  }

  if (/已达(?:到)?单节点重试上限|已原地重试\s*2\s*次/i.test(raw)) {
    return {
      title: `已达原地重试上限（${MAX_IN_PLACE_RETRIES}/${MAX_IN_PLACE_RETRIES} 次）`,
      explanation: raw,
      suggestion: '请根据具体报错修改提示词、模型或清晰度后再重新生成。',
      retryable: false,
      raw,
    };
  }

  if (/ECONNRESET|socket hang up|UND_ERR_SOCKET|unexpected eof|连接被.*断开/i.test(raw)) {
    return {
      title: '上游连接被中途断开（ECONNRESET）',
      explanation: '等待模型出图/出视频期间，上游接口网关或代理主动断开了连接（通常由网关长连接超时、上游并发拥塞或网络波动引起）。',
      suggestion: `属于瞬时网络/网关抖动，可原地重试（最多 ${MAX_IN_PLACE_RETRIES} 次）；若连续断开，建议稍等片刻或降低分辨率/换模型。`,
      retryable: true,
      raw,
    };
  }

  if (/TimeoutError|ETIMEDOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT|超过\s*\d+\s*秒|timed?\s*out/i.test(raw)) {
    return {
      title: '上游生成超时',
      explanation: '上游模型在等待窗口内未能返回结果（通常因队列拥堵、高分辨率或复杂参考图渲染耗时过长）。',
      suggestion: `可原地重试（最多 ${MAX_IN_PLACE_RETRIES} 次）；若仍超时，可适当降低清晰度或减少参考图数量。`,
      retryable: true,
      raw,
    };
  }

  if (/HTTP\s*400/i.test(raw) && /safety|moderation|policy|blocked|prohibited|sensitive|violat|审核|拦截|安全/i.test(raw)) {
    return {
      title: '触发模型安全审核拦截（HTTP 400）',
      explanation: '上游模型的安全/版权过滤策略拦截了本次提示词或参考图（部分写实人物、特定风格词或参考图也可能误触发）。',
      suggestion: '相同参数直接重试通常仍会被拦，建议微调提示词措辞或更换参考图后再试。',
      retryable: false,
      raw,
    };
  }

  if (/HTTP\s*400|HTTP\s*422/i.test(raw)) {
    return {
      title: '请求参数被上游接口拒绝（HTTP 400/422）',
      explanation: '模型接口不支持当前提交的尺寸、比例、时长、质量或参考图组合，或触发了接口输入校验。',
      suggestion: '请检查画幅比例、清晰度、模型选择或参考图格式后再重新生成。',
      retryable: false,
      raw,
    };
  }

  if (/HTTP\s*429|rate\s*limit|too many requests|quota|限流|额度/i.test(raw)) {
    return {
      title: '上游接口触发并发或频率限流（HTTP 429）',
      explanation: '短时间内并发请求数或配额超出上游限制，请求被临时拒绝。',
      suggestion: `稍等 10–30 秒后原地重试（最多 ${MAX_IN_PLACE_RETRIES} 次）。`,
      retryable: true,
      raw,
    };
  }

  if (/HTTP\s*50[0234]|HTTP\s*52[024]|bad gateway|service unavailable|overloaded/i.test(raw)) {
    return {
      title: '上游模型服务暂时不可用（HTTP 5xx）',
      explanation: '上游推理服务或中转网关返回服务端异常，通常为临时过载或节点抖动。',
      suggestion: `可原地重试（最多 ${MAX_IN_PLACE_RETRIES} 次）；若持续报错请稍后再试或切换模型。`,
      retryable: true,
      raw,
    };
  }

  if (/ENOTFOUND|ECONNREFUSED|EAI_AGAIN|HTTP\s*401|HTTP\s*403/i.test(raw)) {
    return {
      title: '接口连通性或鉴权失败',
      explanation: '无法连接到目标接口地址，或 API Key / 权限校验未通过。',
      suggestion: '请检查模型接口配置、API Key 与本地网络/代理设置。',
      retryable: false,
      raw,
    };
  }

  return {
    title: '上游生成返回异常',
    explanation: raw,
    suggestion: `可原地重试（最多 ${MAX_IN_PLACE_RETRIES} 次），或调整提示词与参数后再试。`,
    retryable: true,
    raw,
  };
}
