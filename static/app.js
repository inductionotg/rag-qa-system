const statusDot = document.getElementById("statusDot");
const statusText = document.getElementById("statusText");
const collectionNameEl = document.getElementById("collectionName");
const docCountEl = document.getElementById("docCount");
const refreshStatusBtn = document.getElementById("refreshStatusBtn");

const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("fileInput");
const uploadStatus = document.getElementById("uploadStatus");
const clearCollectionBtn = document.getElementById("clearCollectionBtn");

const messagesEl = document.getElementById("messages");
const emptyState = document.getElementById("emptyState");
const queryForm = document.getElementById("queryForm");
const questionInput = document.getElementById("questionInput");
const sendBtn = document.getElementById("sendBtn");

const includeSourcesEl = document.getElementById("includeSources");
const enableEvalEl = document.getElementById("enableEval");
const enableStreamEl = document.getElementById("enableStream");

// ---------- Status & Collection Info ----------

async function fetchStatus() {
  statusDot.className = "status-dot";
  statusText.textContent = "Checking connection...";

  try {
    const [readyRes, infoRes] = await Promise.all([
      fetch("/health/ready"),
      fetch("/documents/info"),
    ]);

    if (readyRes.ok) {
      statusDot.classList.add("ready");
      statusText.textContent = "Qdrant connected & ready";
    } else {
      const err = await readyRes.json().catch(() => ({}));
      statusDot.classList.add("error");
      statusText.textContent = err.detail || "Service not ready";
    }

    if (infoRes.ok) {
      const info = await infoRes.json();
      collectionNameEl.textContent = info.collection_name ?? "—";
      docCountEl.textContent = info.total_documents ?? "0";
    }
  } catch (err) {
    statusDot.classList.add("error");
    statusText.textContent = "Backend unreachable";
  }
}

refreshStatusBtn.addEventListener("click", fetchStatus);

// ---------- Document Upload ----------

function showUploadStatus(message, type) {
  uploadStatus.textContent = message;
  uploadStatus.className = `upload-status ${type}`;
}

async function uploadFile(file) {
  if (!file) return;
  showUploadStatus(`Uploading "${file.name}"...`, "loading");

  const formData = new FormData();
  formData.append("file", file);

  try {
    const res = await fetch("/documents/upload", {
      method: "POST",
      body: formData,
    });
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.detail || data.message || "Upload failed");
    }

    showUploadStatus(
      `Uploaded "${data.filename}" (${data.chunks_created} chunks created).`,
      "success"
    );
    await fetchStatus();
  } catch (err) {
    showUploadStatus(`Error: ${err.message}`, "error");
  } finally {
    fileInput.value = "";
  }
}

dropzone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", (e) => uploadFile(e.target.files[0]));

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("dragover");
});

dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  if (e.dataTransfer.files.length > 0) {
    uploadFile(e.dataTransfer.files[0]);
  }
});

// ---------- Clear Collection ----------

clearCollectionBtn.addEventListener("click", async () => {
  if (!confirm("Delete all indexed documents from the vector store?")) return;

  try {
    const res = await fetch("/documents/collection", { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Failed to delete collection");
    showUploadStatus(data.message || "Collection cleared.", "success");
    await fetchStatus();
  } catch (err) {
    showUploadStatus(`Error: ${err.message}`, "error");
  }
});

// ---------- Chat & Querying ----------

function appendMessage(role, text) {
  if (emptyState) emptyState.remove();
  const div = document.createElement("div");
  div.className = `msg msg-${role}`;
  div.textContent = text;
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return div;
}

function appendMetadataAndSources(msgEl, data) {
  const meta = document.createElement("div");
  meta.className = "msg-meta";

  if (typeof data.processing_time_ms === "number") {
    const timeBadge = document.createElement("span");
    timeBadge.className = "badge";
    timeBadge.textContent = `${Math.round(data.processing_time_ms)} ms`;
    meta.appendChild(timeBadge);
  }

  if (data.evaluation) {
    const ev = data.evaluation;
    if (ev.error) {
      const errBadge = document.createElement("span");
      errBadge.className = "badge badge-warn";
      errBadge.textContent = `Eval error: ${ev.error}`;
      meta.appendChild(errBadge);
    } else {
      if (typeof ev.faithfulness === "number") {
        const b = document.createElement("span");
        b.className = "badge badge-good";
        b.textContent = `Faithfulness: ${(ev.faithfulness * 100).toFixed(1)}%`;
        meta.appendChild(b);
      }
      if (typeof ev.answer_relevancy === "number") {
        const b = document.createElement("span");
        b.className = "badge badge-good";
        b.textContent = `Relevancy: ${(ev.answer_relevancy * 100).toFixed(1)}%`;
        meta.appendChild(b);
      }
    }
  }

  if (meta.childElementCount > 0) {
    msgEl.appendChild(meta);
  }

  if (Array.isArray(data.sources) && data.sources.length > 0) {
    const details = document.createElement("details");
    details.className = "sources-box";

    const summary = document.createElement("summary");
    summary.textContent = `Sources (${data.sources.length})`;
    details.appendChild(summary);

    data.sources.forEach((src, idx) => {
      const item = document.createElement("div");
      item.className = "source-item";

      const metaDiv = document.createElement("div");
      metaDiv.className = "source-meta";
      const sourceName = src.metadata?.source || src.metadata?.filename || `Chunk ${idx + 1}`;
      const page = src.metadata?.page !== undefined ? ` • Page ${src.metadata.page + 1}` : "";
      metaDiv.textContent = `${sourceName}${page}`;

      const contentDiv = document.createElement("div");
      contentDiv.textContent = src.content;

      item.appendChild(metaDiv);
      item.appendChild(contentDiv);
      details.appendChild(item);
    });

    msgEl.appendChild(details);
  }
}

async function handleStreamQuery(question, assistantMsg) {
  const res = await fetch("/query/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      include_sources: false,
      enable_evaluation: false,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Streaming request failed");
  }

  assistantMsg.textContent = "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    assistantMsg.textContent += decoder.decode(value, { stream: true });
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }
}

async function handleStandardQuery(question, assistantMsg) {
  const res = await fetch("/query", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      include_sources: includeSourcesEl.checked,
      enable_evaluation: enableEvalEl.checked,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || data.message || "Query failed");
  }

  assistantMsg.textContent = data.answer;
  appendMetadataAndSources(assistantMsg, data);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

queryForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const question = questionInput.value.trim();
  if (!question) return;

  appendMessage("user", question);
  questionInput.value = "";
  questionInput.style.height = "auto";
  sendBtn.disabled = true;

  const assistantMsg = appendMessage(
    "assistant",
    enableEvalEl.checked && !enableStreamEl.checked
      ? "Thinking and running RAGAS evaluation..."
      : "Thinking..."
  );

  try {
    if (enableStreamEl.checked) {
      await handleStreamQuery(question, assistantMsg);
    } else {
      await handleStandardQuery(question, assistantMsg);
    }
  } catch (err) {
    assistantMsg.classList.add("msg-error");
    assistantMsg.textContent = `Error: ${err.message}`;
  } finally {
    sendBtn.disabled = false;
    questionInput.focus();
  }
});

// Auto-grow textarea & Enter to submit
questionInput.addEventListener("input", () => {
  questionInput.style.height = "auto";
  questionInput.style.height = `${Math.min(questionInput.scrollHeight, 150)}px`;
});

questionInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    queryForm.requestSubmit();
  }
});

// Initial load
fetchStatus();
