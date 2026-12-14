const MAX_BUFFER = 1000000;

function fieldValue(line, colon) {
  const raw = line.slice(colon + 1);
  return raw.startsWith(' ') ? raw.slice(1) : raw;
}

export function openSse(
  url,
  { headers, onOpen, onEvent, onActivity, onClose, onError } = {}
) {
  const xhr = new XMLHttpRequest();
  let seen = 0;
  let buffer = '';
  let eventName = '';
  let dataLines = [];
  let httpStatus = 0;
  let opened = false;
  let finished = false;
  let closedByUs = false;
  let poll = null;

  function resetFrame() {
    eventName = '';
    dataLines = [];
  }

  function stopPoll() {
    if (!poll) return;
    clearInterval(poll);
    poll = null;
  }

  function end(status) {
    if (finished || closedByUs) return;
    finished = true;
    stopPoll();
    onClose?.(status);
    if (xhr.readyState !== 4) {
      try {
        xhr.abort();
      } catch {}
    }
  }

  function pushFrame() {
    if (dataLines.length === 0) {
      resetFrame();
      return;
    }
    const message = {
      event: eventName || 'message',
      data: dataLines.join('\n'),
    };
    resetFrame();
    onEvent?.(message);
  }

  function consumeLine(line) {
    if (line === '') {
      pushFrame();
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? '' : fieldValue(line, colon);
    if (field === 'event') eventName = value;
    else if (field === 'data') dataLines.push(value);
  }

  function pump(fromProgress) {
    if (finished || closedByUs) return;
    if (httpStatus && httpStatus !== 200) {
      if (fromProgress) onActivity?.();
      return;
    }

    let text = '';
    try {
      text = xhr.responseText || '';
    } catch {
      return;
    }
    if (text.length < seen) {
      seen = 0;
      buffer = '';
      resetFrame();
    }

    const received = text.length > seen;
    if (received) {
      buffer += text.slice(seen);
      seen = text.length;
      const lines = buffer.split(/\r\n|\r|\n/);
      buffer = lines.pop() ?? '';
      for (let i = 0; i < lines.length; i += 1) {
        if (finished || closedByUs) return;
        consumeLine(lines[i]);
      }
    }
    if (finished || closedByUs) return;
    if (seen > MAX_BUFFER) {
      end(200);
      return;
    }
    if (fromProgress || received) onActivity?.();
  }

  xhr.open('GET', url);
  Object.entries(headers || {}).forEach(([key, value]) => {
    if (value == null) return;
    const name = key.toLowerCase();
    if (name === 'accept' || name === 'cache-control') return;
    xhr.setRequestHeader(key, String(value));
  });
  xhr.setRequestHeader('Accept', 'text/event-stream');
  xhr.setRequestHeader('Cache-Control', 'no-cache');

  xhr.onprogress = () => pump(true);
  xhr.onreadystatechange = () => {
    if (xhr.readyState === 2) {
      httpStatus = xhr.status;
      if (xhr.status === 200 && !opened && !finished && !closedByUs) {
        opened = true;
        onOpen?.();
      }
      return;
    }
    if (xhr.readyState === 3) {
      pump(false);
      return;
    }
    if (xhr.readyState === 4 && !closedByUs && !finished) {
      pump(false);
      end(httpStatus || xhr.status || 0);
    }
  };
  xhr.onerror = () => {
    if (closedByUs || finished) return;
    onError?.();
    end(httpStatus || 0);
  };

  xhr.send();
  poll = setInterval(() => pump(false), 1000);

  return function close() {
    stopPoll();
    if (closedByUs) return;
    closedByUs = true;
    finished = true;
    try {
      xhr.abort();
    } catch {}
  };
}
