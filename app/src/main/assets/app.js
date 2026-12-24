const editor = document.getElementById('code');
const output = document.getElementById('output');
const lines = document.getElementById('lineNumbers');
let busy = false;

function updateLines() {
  lines.textContent = Array.from({length: editor.value.split('\n').length}, (_, i) => i + 1).join('\n');
}
function updateCursor() {
  const row = editor.value.slice(0, editor.selectionStart).split('\n');
  document.getElementById('cursorInfo').textContent = `Ln ${row.length}, Col ${row[row.length-1].length + 1}`;
}
editor.addEventListener('input', updateLines);
editor.addEventListener('keyup', updateCursor);
editor.addEventListener('click', updateCursor);
editor.addEventListener('scroll', () => { lines.scrollTop = editor.scrollTop; });
editor.addEventListener('keydown', e => {
  if (e.key === 'Tab') {
    e.preventDefault();
    editor.setRangeText('    ', editor.selectionStart, editor.selectionEnd, 'end');
    updateLines();
  }
  if (e.key === 'Enter') {
    const a = editor.selectionStart;
    const line = editor.value.slice(0, a).split('\n').pop();
    const indent = (line.match(/^\s*/) || [''])[0];
    if (indent) {
      e.preventDefault();
      editor.setRangeText('\n' + indent, a, editor.selectionEnd, 'end');
      updateLines();
    }
  }
});
function runCode() {
  if (busy) return;
  busy = true;
  const btn = document.getElementById('runBtn');
  btn.disabled = true; btn.innerHTML = '◌ <span>Running</span>';
  output.classList.remove('error');
  output.textContent = 'Running your script…';
  document.getElementById('runStatus').textContent = 'Running';
  PyGlass.runPython(editor.value);
}
window.onPythonResult = (result, isError) => {
  output.textContent = result;
  output.classList.toggle('error', isError);
  document.getElementById('runStatus').textContent = isError ? 'Finished with errors' : 'Finished';
  const btn = document.getElementById('runBtn');
  btn.disabled = false; btn.innerHTML = '▶ <span>Run</span>';
  busy = false;
};
function clearOutput() {
  output.classList.remove('error');
  output.textContent = 'Output cleared. Run your code to see results.';
  document.getElementById('runStatus').textContent = 'Idle';
}
function saveCurrent() {
  document.getElementById('runStatus').textContent = PyGlass.saveFile(document.getElementById('filename').textContent, editor.value);
}
function newFile() {
  const name = prompt('New Python file name', 'untitled.py');
  if (!name) return;
  const file = name.endsWith('.py') ? name : name + '.py';
  document.getElementById('filename').textContent = file;
  document.getElementById('tabname').textContent = file;
  editor.value = '# ' + file + '\n\n';
  updateLines(); editor.focus();
}
function toggleFiles() {
  const drawer = document.getElementById('fileDrawer');
  drawer.classList.toggle('hidden');
  if (drawer.classList.contains('hidden')) return;
  let names = [];
  try { names = JSON.parse(PyGlass.listFiles()); } catch (_) {}
  const list = document.getElementById('fileList');
  list.innerHTML = '';
  if (!names.length) list.textContent = 'No saved .py files yet.';
  names.forEach(name => {
    const button = document.createElement('button');
    button.className = 'file-item'; button.textContent = '▧  ' + name;
    button.onclick = () => {
      editor.value = PyGlass.openFile(name);
      document.getElementById('filename').textContent = name;
      document.getElementById('tabname').textContent = name;
      updateLines(); toggleFiles();
    };
    list.appendChild(button);
  });
}
updateLines();

let hostRunning = false;
let requireMcpToken = true;
let statusToolAllowed = true;
function showMcpTab(name, button) {
  document.querySelectorAll('.mcp-tab-page').forEach(el => el.classList.add('hidden'));
  document.getElementById('mcp-' + name).classList.remove('hidden');
  document.querySelectorAll('.mcp-tab').forEach(el => el.classList.remove('active'));
  if (button) button.classList.add('active');
  if (name === 'activity') refreshMcpActivity();
}
function toggleMcpServer() {
  if (hostRunning) PyGlass.stopMcpServer();
  else {
    document.getElementById('mcpStatus').textContent = 'Starting embedded server…';
    PyGlass.startMcpServer();
  }
}
function stopMcpServerUi() { PyGlass.stopMcpServer(); }
function toggleRequireToken() {
  requireMcpToken = !requireMcpToken;
  document.getElementById('tokenToggle').classList.toggle('on', requireMcpToken);
  PyGlass.setMcpRequireToken(requireMcpToken);
}
function toggleStatusTool() {
  statusToolAllowed = !statusToolAllowed;
  document.getElementById('statusToolToggle').classList.toggle('on', statusToolAllowed);
  PyGlass.setMcpStatusTool(statusToolAllowed);
}
function rotateMcpToken() {
  if (!hostRunning) {
    document.getElementById('mcpStatus').textContent = 'Start the server before rotating its token.';
    return;
  }
  PyGlass.rotateMcpToken();
  document.getElementById('mcpStatus').textContent = 'Token rotated. Update your MCP client credentials.';
}
window.onLocalMcpToken = token => {
  document.getElementById('mcpAccessToken').value = token;
  document.getElementById('mcpAccessToken').type = 'password';
};
window.onLocalMcpState = (state, endpoint, token, detail) => {
  const badge = document.getElementById('hostBadge');
  const toggle = document.getElementById('serverToggle');
  if (state === 'online') {
    hostRunning = true;
    badge.textContent = 'ONLINE';
    toggle.classList.add('on');
    document.getElementById('mcpEndpoint').value = endpoint;
    document.getElementById('connectEndpoint').value = endpoint;
    document.getElementById('mcpAccessToken').value = token;
    document.getElementById('mcpStatus').textContent = 'PyGlass local MCP server is running.';
  } else if (state === 'error') {
    hostRunning = false;
    badge.textContent = 'ERROR';
    toggle.classList.remove('on');
    document.getElementById('mcpStatus').textContent = 'Could not start server: ' + detail;
  } else {
    hostRunning = false;
    badge.textContent = 'OFFLINE';
    toggle.classList.remove('on');
    document.getElementById('mcpStatus').textContent = 'Server is stopped.';
    document.getElementById('mcpAccessToken').value = 'Start server to generate token';
  }
};
window.onMcpActivity = message => {
  const box = document.getElementById('mcpActivity');
  if (box.textContent === 'No activity yet.') box.textContent = '';
  const row = document.createElement('div');
  row.className = 'activity-row';
  row.textContent = new Date().toLocaleTimeString() + ' · ' + message;
  box.prepend(row);
};
function refreshMcpActivity() {
  try {
    const rows = JSON.parse(PyGlass.getMcpActivity());
    const box = document.getElementById('mcpActivity');
    box.innerHTML = '';
    if (!rows.length) box.textContent = 'No activity yet.';
    rows.forEach(item => {
      const row = document.createElement('div');
      row.className = 'activity-row';
      row.textContent = item;
      box.appendChild(row);
    });
  } catch (_) {}
}
function copyValue(id) {
  const input = document.getElementById(id);
  const oldType = input.type;
  input.type = 'text';
  input.select();
  try {
    document.execCommand('copy');
    document.getElementById('mcpStatus').textContent = 'Copied. Keep your bearer token private.';
  } catch (_) {
    document.getElementById('mcpStatus').textContent = 'Select and copy the value manually.';
  }
  input.type = oldType;
}
function toggleToken() {
  const input = document.getElementById('mcpAccessToken');
  input.type = input.type === 'password' ? 'text' : 'password';
}
