// MetaIntent Modern Interface
const API_BASE = (window.METAINTENT_BASE !== undefined && window.METAINTENT_BASE !== null)
  ? String(window.METAINTENT_BASE).replace(/\/$/, '')
  : String(window.location.origin || 'http://127.0.0.1:8787').replace(/\/$/, '');
const API_ENDPOINT = window.METAINTENT_API || `${API_BASE}/metaintent`;
let sessionId = null;
let messageCount = 0;
let backendOnline = false;

function setHeroForBackend(online) {
    backendOnline = online;
    const label = document.getElementById('heroPrimaryLabel');
    const btn = document.getElementById('heroPrimaryBtn');
    if (!label || !btn) return;
    if (online) {
        label.textContent = 'Try demo';
        btn.onclick = startDemo;
    } else {
        label.textContent = 'Install npm';
        btn.onclick = () => {
            document.getElementById('install')?.scrollIntoView({ behavior: 'smooth' });
        };
    }
}

async function refreshBackendStatus() {
    try {
        const res = await fetch(`${API_BASE}/health`, { cache: 'no-store' });
        if (!res.ok) throw new Error('health failed');
        const data = await res.json();
        const backend = data.backend || 'ollama';
        const fast = data.models?.fast || data.models?.default || backend;
        const short = String(fast).replace(':latest', '').replace(/^meta\//, '');
        const online = data.ok !== false;
        const label =
            backend === 'nim'
                ? `NVIDIA NIM · ${short}`
                : `Local Ollama · ${short}`;
        const badge = document.getElementById('poweredBadgeText');
        const chatStatus = document.getElementById('chatStatusText');
        if (badge) badge.textContent = online ? label : 'API offline · use npm';
        if (chatStatus) chatStatus.textContent = online ? label : 'API offline';
        const indicator = document.querySelector('#poweredBadge .status-indicator');
        if (indicator) indicator.classList.toggle('offline', !online);
        setHeroForBackend(online);
    } catch {
        const badge = document.getElementById('poweredBadgeText');
        if (badge) badge.textContent = 'API offline · use npm';
        const indicator = document.querySelector('#poweredBadge .status-indicator');
        if (indicator) indicator.classList.add('offline');
        setHeroForBackend(false);
    }
}

function wireInstallCopy() {
    document.querySelectorAll('.install-copy').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const text = btn.getAttribute('data-copy') || '';
            try {
                await navigator.clipboard.writeText(text.replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
                const prev = btn.textContent;
                btn.textContent = 'Copied';
                setTimeout(() => { btn.textContent = prev || 'Copy'; }, 1200);
            } catch {
                btn.textContent = 'Select & copy';
            }
        });
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        refreshBackendStatus();
        wireInstallCopy();
    });
} else {
    refreshBackendStatus();
    wireInstallCopy();
}

function startDemo() {
    if (!backendOnline) {
        document.getElementById('install')?.scrollIntoView({ behavior: 'smooth' });
        return;
    }
    document.getElementById('heroSection').classList.add('hidden');
    document.getElementById('chatSection').classList.remove('hidden');
    document.getElementById('chatInput')?.focus();
}

function closeChat() {
    document.getElementById('chatSection').classList.add('hidden');
    document.getElementById('heroSection').classList.remove('hidden');
}

async function sendMessage() {
    const input = document.getElementById('chatInput').value.trim();
    if (!input) return;
    
    const sendBtn = document.getElementById('sendBtn');
    if (sendBtn.disabled) return; // Prevent double-sending
    
    sendBtn.disabled = true;
    
    addMessage('user', input);
    document.getElementById('chatInput').value = '';
    messageCount++;
    
    try {
        const action = sessionId ? 'clarify' : 'start';
        const response = await fetch(API_ENDPOINT, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({ action, sessionId, input }),
            mode: 'cors'
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();

        if (!sessionId && data.sessionId) {
            sessionId = data.sessionId;
        }
        
        // Check for errors
        if (data.error) {
            addMessage('ai', `Error: ${data.error}<br><br>Let's start fresh. What would you like to do?`);
            sessionId = null; // Reset session
            return;
        }
        
        // Update UI
        updateStats(data);
        
        // Add response
        if (data.response) {
            addMessage('ai', data.response);
        }
        
        // Show generate button when ready
        if (data.status === 'ready' && !data.needsClarification) {
            showGenerateButton();
        }
        
    } catch (error) {
        let errorMsg = 'API unreachable. ';
        if (error.message.includes('Failed to fetch') || error.name === 'TypeError') {
            errorMsg += 'For the real workflow use the npm package:<br><br>';
            errorMsg += '<code>npx metaintent bootstrap "your idea" --workspace</code><br><br>';
            errorMsg += 'Or locally: <code>npm run local</code> + Ollama. ';
            errorMsg += '<a href="#install">Install section</a>';
        } else {
            errorMsg += error.message;
        }
        addMessage('ai', errorMsg);
        sessionId = null;
        setHeroForBackend(false);
    } finally {
        sendBtn.disabled = false;
    }
}

function addMessage(role, content) {
    const messagesDiv = document.getElementById('chatMessages');
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role}`;
    
    // Format content properly
    const formattedContent = content
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>')
        .replace(/•/g, '<br>•');
    
    messageDiv.innerHTML = `
        <div class="message-avatar">
            <img src="assets/logo.png?v=12" alt="" width="40" height="40" decoding="async">
        </div>
        <div class="message-content">
            <div class="message-text">${formattedContent}</div>
        </div>
    `;
    
    messagesDiv.appendChild(messageDiv);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function updateStats(data) {
    const ambiguity = (typeof data.ambiguityScore === 'number') ? data.ambiguityScore : 100;
    const clarity = Math.max(0, Math.min(100, 100 - ambiguity));
    document.getElementById('clarityValue').textContent = `${clarity}%`;

    const policy = data.policy;
    const actionEl = document.getElementById('policyActionValue');
    const entropyEl = document.getElementById('entropyValue');
    if (policy) {
        actionEl.textContent = String(policy.action || '—').toUpperCase();
        entropyEl.textContent =
            typeof policy.entropy === 'number' ? policy.entropy.toFixed(2) : '—';
        renderPolicyPanel(policy);
    } else {
        actionEl.textContent = '—';
        entropyEl.textContent = '—';
        document.getElementById('policyPanel')?.classList.add('hidden');
    }

    const iteration = data.iteration !== undefined ? data.iteration + 1 : messageCount;
    document.getElementById('iterationValue').textContent = iteration;
}

function renderPolicyPanel(policy) {
    const panel = document.getElementById('policyPanel');
    const list = document.getElementById('policyHypotheses');
    if (!panel || !list) return;

    const hyps = Array.isArray(policy.hypotheses) ? policy.hypotheses.slice(0, 3) : [];
    if (!hyps.length) {
        panel.classList.add('hidden');
        return;
    }

    const defects = Array.isArray(policy.requirementDefects)
        ? policy.requirementDefects.join(', ')
        : '';
    const cons = policy.consistency;
    const consLine = cons
        ? `<div class="policy-hyp">Consistency: <strong>${cons.consistent ? 'agree' : 'diverge'}</strong> (${cons.agreement ?? '—'}) — ${escapeHtml(cons.note || '')}</div>`
        : '';
    const defectLine = defects
        ? `<div class="policy-hyp">Defects: <strong>${escapeHtml(defects)}</strong></div>`
        : '';

    list.innerHTML =
        defectLine +
        consLine +
        hyps
            .map((h) => {
                const pct = Math.round((h.confidence || 0) * 100);
                return `<div class="policy-hyp"><strong>${pct}%</strong> · ${escapeHtml(h.label)} — ${escapeHtml(h.description || '')}</div>`;
            })
            .join('');
    panel.classList.remove('hidden');
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

let isGenerating = false;
let isExecuting = false;
let lastDefaultTask = null;

function listHtml(items, bullet = '•') {
    if (!items || !items.length) return '';
    return items.map((item) => `${bullet} ${item}<br>`).join('');
}

function renderAgentSpec(spec) {
    let message = `<strong>✨ Agent blueprint ready: ${spec.name}</strong><br><br>`;
    message += `<strong>Purpose:</strong> ${spec.purpose}<br><br>`;

    if (spec.techStack?.length) {
        message += `<strong>Tech stack:</strong> ${spec.techStack.join(' · ')}<br><br>`;
    }

    if (spec.capabilities?.length) {
        message += `<strong>Capabilities:</strong><br>${listHtml(spec.capabilities)}<br>`;
    }

    if (spec.roadmap?.length) {
        message += `<strong>Roadmap:</strong><br>`;
        spec.roadmap.forEach((step, i) => {
            message += `${i + 1}. ${step}<br>`;
        });
        message += '<br>';
    }

    if (spec.firstTasks?.length) {
        message += `<strong>Do this week:</strong><br>${listHtml(spec.firstTasks, '☐')}<br>`;
    }

    if (spec.deliverables?.length) {
        message += `<strong>Deliverables:</strong><br>${listHtml(spec.deliverables)}<br>`;
    }

    if (spec.risks?.length) {
        message += `<strong>Risks:</strong><br>${listHtml(spec.risks, '⚠️')}<br>`;
    }

    if (spec.successCriteria?.length) {
        message += `<strong>Success criteria:</strong><br>${listHtml(spec.successCriteria, '✓')}<br>`;
    }

    if (spec.starterOutline) {
        const outline = String(spec.starterOutline)
            .replace(/\n/g, '<br>')
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        message += `<strong>Starter outline:</strong><br>${outline}<br><br>`;
    }

    message += `<strong>Complexity:</strong> ${spec.estimatedComplexity || 'moderate'} · <strong>Architecture:</strong> ${spec.suggestedArchitecture || 'single'}`;
    return message;
}

async function generateAgent() {
    if (isGenerating || !sessionId) return;
    isGenerating = true;

    addMessage('ai', '🎨 Designing a practical agent blueprint (stack, roadmap, first tasks)...');

    try {
        const response = await fetch(API_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'generate', sessionId, confirmed: true }),
        });

        const data = await response.json();
        if (data.error) {
            addMessage('ai', `Could not generate yet: ${data.error}`);
            return;
        }

        if (data.agentSpec) {
            addMessage('ai', renderAgentSpec(data.agentSpec));
            lastDefaultTask = data.defaultTask || data.agentSpec.firstTasks?.[0] || null;
            showExecuteButton(lastDefaultTask);
        } else {
            addMessage('ai', data.formattedDisplay || 'Agent created!');
        }

        addMessage('ai', 'You can run the first task now, or describe a new idea to start another session.');
    } catch (error) {
        console.error('Generation error:', error);
        addMessage('ai', 'Had trouble generating the agent. Want to try again?');
    } finally {
        isGenerating = false;
    }
}

async function executeFirstTask(task) {
    if (isExecuting || !sessionId) return;
    isExecuting = true;

    const runTask = task || lastDefaultTask || 'Create a practical 7-day MVP plan and checklist';
    addMessage('user', `⚙️ Run task: ${runTask}`);
    addMessage('ai', '⚙️ Agent is executing your first deliverable...');

    try {
        const response = await fetch(API_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'execute', sessionId, task: runTask }),
        });
        const data = await response.json();
        if (data.error) {
            addMessage('ai', `Execute failed: ${data.error}`);
            return;
        }

        const resultText = (data.result || '')
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/^### (.*)$/gm, '<strong>$1</strong>')
            .replace(/^## (.*)$/gm, '<strong>$1</strong>')
            .replace(/^# (.*)$/gm, '<strong>$1</strong>')
            .replace(/\n/g, '<br>');

        addMessage(
            'ai',
            `<strong>✅ ${data.agentName || 'Agent'} finished</strong><br><br>${resultText}`
        );
    } catch (error) {
        console.error('Execute error:', error);
        addMessage('ai', 'Execution failed. Check that Ollama is running, then try again.');
    } finally {
        isExecuting = false;
    }
}

function showGenerateButton() {
    const messagesDiv = document.getElementById('chatMessages');
    const buttonDiv = document.createElement('div');
    buttonDiv.className = 'generate-button-container';
    buttonDiv.innerHTML = `
        <button class="btn-generate" onclick="bootstrapProject()">
            📦 Bootstrap Project Pack
        </button>
        <button class="btn-generate btn-execute" onclick="generateAgent()">
            ✨ Blueprint only
        </button>
    `;
    messagesDiv.appendChild(buttonDiv);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

async function bootstrapProject() {
    if (!sessionId) return;
    addMessage('ai', '📦 Locking intent and writing project pack (intent.json, agent.md, week1.md)...');
    try {
        const response = await fetch(API_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'bootstrap',
                sessionId,
                mode: 'workspace',
            }),
        });
        const data = await response.json();
        if (data.error) {
            addMessage('ai', `Bootstrap failed: ${data.error}`);
            return;
        }
        if (data.needsClarification) {
            addMessage('ai', data.response || 'Need a bit more detail first.');
            return;
        }
        const dir = data.artifacts?.projectDir || '(unknown)';
        const files = data.artifacts?.files
            ? Object.values(data.artifacts.files).map((f) => `• ${f}`).join('<br>')
            : '';
        const sec = data.artifacts?.securityProfile || data.lockedIntent?.securityProfile || '';
        addMessage(
            'ai',
            `<strong>✅ Project pack ready</strong><br><br>` +
                `<strong>Folder:</strong> ${escapeHtml(dir)}` +
                (sec ? `<br><strong>Security profile:</strong> ${escapeHtml(sec)}` : '') +
                `<br><br>${files}<br><br>` +
                `Locked: <strong>${escapeHtml(data.lockedIntent?.title || '')}</strong> — ${escapeHtml(data.lockedIntent?.goal || '')}` +
                `<br>Success: ${escapeHtml(data.lockedIntent?.successMetric || '')}` +
                `<br>${escapeHtml(data.message || '')}`
        );
        if (data.agentSpec) {
            addMessage('ai', renderAgentSpec(data.agentSpec));
            lastDefaultTask = data.defaultTask || data.agentSpec.firstTasks?.[0] || null;
            showExecuteButton(lastDefaultTask);
        }
    } catch (error) {
        console.error(error);
        addMessage('ai', 'Bootstrap failed. Is the local server running?');
    }
}

function showExecuteButton(task) {
    const messagesDiv = document.getElementById('chatMessages');
    const buttonDiv = document.createElement('div');
    buttonDiv.className = 'generate-button-container';
    const label = task
        ? `⚙️ Run first task`
        : `⚙️ Execute agent`;
    const safeTask = (task || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    buttonDiv.innerHTML = `
        <button class="btn-generate btn-execute" onclick="executeFirstTask('${safeTask}')">
            ${label}
        </button>
    `;
    messagesDiv.appendChild(buttonDiv);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

document.getElementById('chatInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

// Voice Input Functionality
let mediaRecorder = null;
let audioChunks = [];

async function toggleVoiceInput() {
    const voiceBtn = document.getElementById('voiceBtn');
    const voiceRecording = document.getElementById('voiceRecording');
    
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        stopVoiceInput();
        return;
    }
    
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];
        
        mediaRecorder.ondataavailable = (event) => {
            audioChunks.push(event.data);
        };
        
        mediaRecorder.onstop = async () => {
            const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
            await processVoiceInput(audioBlob);
            
            // Stop all tracks
            stream.getTracks().forEach(track => track.stop());
        };
        
        mediaRecorder.start();
        voiceBtn.classList.add('recording');
        voiceRecording.classList.remove('hidden');
    } catch (error) {
        console.error('Error accessing microphone:', error);
        addMessage('ai', '⚠️ Could not access microphone. Please check your browser permissions.');
    }
}

function stopVoiceInput() {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
        document.getElementById('voiceBtn').classList.remove('recording');
        document.getElementById('voiceRecording').classList.add('hidden');
    }
}

async function processVoiceInput(audioBlob) {
    addMessage('ai', '🎤 Processing your voice input...');
    
    try {
        // For demo purposes, show a message that voice processing would happen here
        // In production, you would send the audio to a speech-to-text service
        addMessage('ai', '✨ Voice capture works locally. Speech-to-text is not wired yet — for now, type your idea and the local Ollama models will clarify it.');
        
        // TODO: local STT (e.g. whisper.cpp / browser SpeechRecognition)
        
    } catch (error) {
        console.error('Error processing voice:', error);
        addMessage('ai', '⚠️ Error processing voice input. Please try typing instead.');
    }
}

// File Upload Functionality
let uploadedFile = null;

function handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    uploadedFile = file;
    
    // Show file preview
    const filePreview = document.getElementById('filePreview');
    const fileName = document.getElementById('fileName');
    fileName.textContent = `📎 ${file.name} (${formatFileSize(file.size)})`;
    filePreview.classList.remove('hidden');
    
    // Add message about file
    addMessage('user', `📎 Uploaded: ${file.name}`);
    addMessage('ai', '✨ File received locally. Text extraction for PDFs/images is still a TODO — tell me in chat what the file is about and I will clarify your intent with Ollama.');
    
    // TODO: local text extraction for txt/pdf; optional local OCR
}

function removeFile() {
    uploadedFile = null;
    document.getElementById('filePreview').classList.add('hidden');
    document.getElementById('fileInput').value = '';
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}
