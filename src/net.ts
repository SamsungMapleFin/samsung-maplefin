// Async XHR only: on Maple 5.1 a synchronous XHR fires onreadystatechange just once.

export interface HttpResponse {
  status: number;
  text: string;
}

export function request(
  method: string,
  url: string,
  headers: { [k: string]: string },
  body: string | null,
  timeoutMs = 20000,
): Promise<HttpResponse> {
  return new Promise<HttpResponse>((resolve, reject) => {
    const x = new XMLHttpRequest();
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try {
        x.abort();
      } catch (e) {
        /* ignore */
      }
      reject(new Error('timeout ' + method + ' ' + url));
    }, timeoutMs);
    x.onreadystatechange = () => {
      if (x.readyState !== 4 || done) return;
      done = true;
      clearTimeout(timer);
      if (x.status === 0) reject(new Error('network error ' + method + ' ' + url));
      else resolve({ status: x.status, text: x.responseText });
    };
    x.open(method, url, true);
    for (const k in headers) x.setRequestHeader(k, headers[k]);
    x.send(body);
  });
}

/** fire-and-forget GET (logging); never throws */
export function beacon(url: string): void {
  try {
    const x = new XMLHttpRequest();
    x.open('GET', url, true);
    x.send(null);
  } catch (e) {
    /* ignore */
  }
}

export interface HeadersResult {
  ms: number;
  readyState: number;
  status: number;
}

/**
 * GET that resolves as soon as the response HEADERS arrive (readyState >= 2) and aborts the body:
 * Jellyfin sends the headers of an HLS segment only once it is transcoded, so this waits for the
 * server without buffering the ~20 MB segment. abort() returns a canceller.
 */
export function waitHeaders(url: string, timeoutMs: number): { done: Promise<HeadersResult>; abort: () => void } {
  const t0 = new Date().getTime();
  const x = new XMLHttpRequest();
  const st = { finished: false, timer: 0 as unknown as ReturnType<typeof setTimeout>, reject: null as null | ((e: Error) => void) };
  const done = new Promise<HeadersResult>((resolve, reject) => {
    st.reject = reject;
    st.timer = setTimeout(() => {
      if (st.finished) return;
      st.finished = true;
      try {
        x.abort();
      } catch (e) {
        /* ignore */
      }
      reject(new Error('timeout'));
    }, timeoutMs);
    x.onreadystatechange = () => {
      if (st.finished || x.readyState < 2) return;
      st.finished = true;
      clearTimeout(st.timer);
      let status = 0;
      try {
        status = x.status;
      } catch (e) {
        status = 0;
      }
      const rs = x.readyState;
      try {
        x.abort();
      } catch (e) {
        /* ignore */
      }
      resolve({ ms: new Date().getTime() - t0, readyState: rs, status: status });
    };
    x.open('GET', url, true);
    x.send(null);
  });
  return {
    done: done,
    abort: function () {
      if (st.finished) return;
      st.finished = true;
      clearTimeout(st.timer);
      try {
        x.abort();
      } catch (e) {
        /* ignore */
      }
      if (st.reject) st.reject(new Error('cancelled'));
    },
  };
}
