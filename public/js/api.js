export async function api(path, options = {}) {
  const method = options.method || 'GET';
  const init = {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  };
  if (options.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  } else if (method !== 'GET') {
    init.headers['Content-Type'] = 'application/json';
    init.body = '{}';
  }
  let response;
  try {
    response = await fetch(path, init);
  } catch {
    const error = new Error('网络连接失败，请检查网络后重试。');
    error.status = 0;
    throw error;
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok || (data && data.ok === false)) {
    const error = new Error((data && data.error) || `请求失败（${response.status}）`);
    error.status = response.status;
    error.code = data ? data.code : '';
    throw error;
  }
  return data || { ok: true };
}
