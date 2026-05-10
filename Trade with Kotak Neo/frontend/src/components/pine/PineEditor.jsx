import React, { useState } from 'react';
import Editor from '@monaco-editor/react';
import { Save, FileCode, CheckCircle2 } from 'lucide-react';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const PineEditor = ({ initialCode, onSave, scriptName: initialName, scriptId }) => {
  const [code, setCode] = useState(initialCode || `// Simplified Pine Script
// Supports: sma(source, length), crossover(a, b), strategy.entry, strategy.close

strategy("My Strategy", overlay=true)

longCondition = crossover(sma(close, 14), sma(close, 28))
shortCondition = crossunder(sma(close, 14), sma(close, 28))

if (longCondition)
    strategy.entry("Long", strategy.long)

if (shortCondition)
    strategy.close("Long")`);
  
  const [name, setName] = useState(initialName || 'New Strategy');
  const [isSaving, setIsSaving] = useState(false);
  const [showToast, setShowToast] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await axios.post(`${API_URL}/api/scripts`, {
        id: scriptId,
        name,
        code
      });
      if (onSave) onSave(res.data.data);
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3000);
    } catch (e) {
      console.error('Save failed', e);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-transparent rounded-2xl overflow-hidden relative">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 bg-transparent border-b border-[var(--border-color)]">
        <div className="flex items-center gap-4">
          <div className="p-2 bg-indigo-500/10 rounded-lg">
            <FileCode className="w-5 h-5 text-indigo-500" />
          </div>
          <input 
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="bg-transparent text-[var(--text-main)] font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500 rounded px-2 py-1 text-lg w-64"
            placeholder="Strategy Name"
          />
        </div>

        <div className="flex items-center gap-3">
          <button 
            onClick={handleSave}
            disabled={isSaving}
            className="flex items-center gap-2 px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl transition-all shadow-lg shadow-indigo-500/20 font-bold uppercase text-xs tracking-widest"
          >
            <Save className="w-4 h-4" />
            {isSaving ? 'Saving...' : 'Save Script'}
          </button>
        </div>
      </div>

      {/* Editor */}
      <div className="flex-1 relative">
        <Editor
          height="100%"
          defaultLanguage="javascript"
          theme="vs-dark"
          value={code}
          onChange={(val) => setCode(val)}
          options={{
            fontSize: 14,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
            padding: { top: 20 },
            fontFamily: 'JetBrains Mono, Menlo, Monaco, Courier New, monospace',
            lineNumbersMinChars: 3,
            glyphMargin: false,
            folding: true,
            lineDecorationsWidth: 10,
          }}
        />
      </div>

      {/* Footer / Info */}
      <div className="px-6 py-3 bg-transparent border-t border-[var(--border-color)] flex justify-between items-center text-[10px] text-[var(--text-muted)] font-bold uppercase tracking-widest">
        <div className="flex gap-4">
          <span>Language: Simplified Pine Script</span>
          <span>Editor Ready</span>
        </div>
        <div className="flex gap-2 items-center">
           <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
           Connected to Engine
        </div>
      </div>

      {/* Toast */}
      {showToast && (
        <div className="absolute bottom-16 right-8 bg-green-600 text-white px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-in slide-in-from-bottom duration-300 z-50">
          <CheckCircle2 className="w-5 h-5" />
          <span className="font-bold uppercase tracking-wider text-xs">Script saved successfully!</span>
        </div>
      )}
    </div>
  );
};

export default PineEditor;
