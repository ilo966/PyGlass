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

let activeMcpEndpoint = "";
let activeMcpTools = [];
function toggleMcpForm() {
  document.getElementById('mcpForm').classList.toggle('hidden');
}
function connectMcp() {
  const name = document.getElementById('mcpName').value.trim();
  const url = document.getElementById('mcpUrl').value.trim();
  const token = document.getElementById('mcpToken').value;
  if (!url) { document.getElementById('mcpStatus').textContent = 'Enter an MCP server URL first.'; return; }
  document.getElementById('mcpStatus').textContent = 'Connecting and discovering tools…';
  document.getElementById('mcpTools').innerHTML = '';
  PyGlass.connectMcp(name, url, token);
}
window.onMcpConnected = (name, endpoint, toolsJson, error) => {
  const status = document.getElementById('mcpStatus');
  const list = document.getElementById('mcpTools');
  list.innerHTML = '';
  if (error) { status.textContent = 'Connection failed: ' + error; return; }
  activeMcpEndpoint = endpoint;
  try { activeMcpTools = JSON.parse(toolsJson); } catch (_) { activeMcpTools = []; }
  status.textContent = 'Connected to ' + name + ' · ' + activeMcpTools.length + ' tools discovered';
  activeMcpTools.forEach(tool => {
    const row = document.createElement('div');
    row.className = 'mcp-tool';
    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = tool.name || 'Unnamed tool';
    const desc = document.createElement('small');
    desc.textContent = tool.description || 'No description provided.';
    info.append(title, desc);
    const call = document.createElement('button');
    call.className = 'tool-call';
    call.textContent = 'Run';
    call.onclick = () => runMcpTool(tool);
    row.append(info, call);
    list.appendChild(row);
  });
};
function runMcpTool(tool) {
  const schema = tool.inputSchema || {type:'object',properties:{}};
  const example = JSON.stringify({}, null, 2);
  const raw = prompt('Review the arguments for ' + tool.name + '. Only run tools you trust.\n\nInput schema: ' + JSON.stringify(schema), example);
  if (raw === null) return;
  try { JSON.parse(raw); } catch (_) { alert('Arguments must be valid JSON.'); return; }
  if (!confirm('Allow this MCP tool to run?\n\n' + tool.name + '\n\n' + (tool.description || 'No description'))) return;
  document.getElementById('mcpStatus').textContent = 'Running ' + tool.name + '…';
  PyGlass.callMcpTool(activeMcpEndpoint, tool.name, raw);
}
window.onMcpToolResult = (result, error) => {
  document.getElementById('mcpStatus').textContent = error ? 'Tool failed: ' + error : 'Tool completed.';
  if (result) {
    const out = document.getElementById('output');
    out.textContent = 'MCP tool result\n' + result;
    out.classList.remove('error');
  }
};


// Built-in demo MCP server. This is an in-app simulator for learning/testing;
// it does not contact an external server or use the network.
const demoMcpTools = [
  { name: 'hello_world', description: 'Return a friendly greeting.', inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Name to greet' } } } },
  { name: 'count_words', description: 'Count words and characters in a text.', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } } },
  { name: 'make_uppercase', description: 'Convert text to uppercase.', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } } }
];
function startDemoMcp() {
  activeMcpEndpoint = 'pyglass://demo';
  activeMcpTools = demoMcpTools;
  const list = document.getElementById('mcpTools');
  list.innerHTML = '';
  document.getElementById('mcpStatus').textContent = 'Demo server connected · 3 tools discovered (runs locally)';
  activeMcpTools.forEach(tool => {
    const row = document.createElement('div');
    row.className = 'mcp-tool';
    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = tool.name;
    const desc = document.createElement('small');
    desc.textContent = tool.description;
    info.append(title, desc);
    const call = document.createElement('button');
    call.className = 'tool-call';
    call.textContent = 'Run';
    call.onclick = () => runMcpTool(tool);
    row.append(info, call);
    list.appendChild(row);
  });
  document.getElementById('mcpForm').classList.add('hidden');
}
function executeDemoTool(name, args) {
  if (name === 'hello_world') return { content: [{ type: 'text', text: 'Hello, ' + (args.name || 'PyGlass creator') + '! Welcome to the demo MCP server.' }] };
  if (name === 'count_words') {
    const textValue = String(args.text || '');
    const words = textValue.trim() ? textValue.trim().split(/\\s+/).length : 0;
    return { content: [{ type: 'text', text: JSON.stringify({ words, characters: textValue.length }) }] };
  }
  if (name === 'make_uppercase') return { content: [{ type: 'text', text: String(args.text || '').toUpperCase() }] };
  throw new Error('Unknown demo tool: ' + name);
}
const realRunMcpTool = window.onMcpToolResult;
window.onMcpToolResult = (result, error) => {
  realRunMcpTool(result, error);
};
const originalRunMcpTool = runMcpTool;
runMcpTool = function(tool) {
  if (activeMcpEndpoint !== 'pyglass://demo') return originalRunMcpTool(tool);
  const schema = tool.inputSchema || { type: 'object', properties: {} };
  const raw = prompt('Demo tool: ' + tool.name + '\\n\\nInput schema: ' + JSON.stringify(schema), '{}');
  if (raw === null) return;
  let args;
  try { args = JSON.parse(raw); } catch (_) { alert('Arguments must be valid JSON.'); return; }
  if (!args || typeof args !== 'object' || Array.isArray(args)) { alert('Arguments must be a JSON object.'); return; }
  if (!confirm('Run this local demo tool?\\n\\n' + tool.name)) return;
  document.getElementById('mcpStatus').textContent = 'Running demo tool ' + tool.name + '…';
  try {
    const result = executeDemoTool(tool.name, args);
    document.getElementById('mcpStatus').textContent = 'Demo tool completed locally.';
    const out = document.getElementById('output');
    out.textContent = 'Demo MCP result\\n' + JSON.stringify(result, null, 2);
    out.classList.remove('error');
  } catch (e) {
    document.getElementById('mcpStatus').textContent = 'Demo tool failed: ' + e.message;
  }
};
