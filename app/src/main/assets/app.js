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
