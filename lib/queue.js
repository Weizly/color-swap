const EventEmitter = require('events');
const crypto = require('crypto');

const id = () => crypto.randomBytes(8).toString('hex');

class JobQueue extends EventEmitter {
  constructor({ concurrency = 3 } = {}) {
    super();
    this.concurrency = concurrency;
    this.tasks = [];
    this.jobs = [];
    this.running = 0;
    this._executor = null;
  }

  setExecutor(fn) {
    this._executor = fn;
  }

  setConcurrency(n) {
    this.concurrency = Math.max(1, Math.min(10, Number(n) || 1));
    this._tick();
    this._emitUpdate();
  }

  addJob({ baseName, productPath, refPaths, prompt, promptKey, outputDir, provider, combos }) {
    const jobId = id();
    const taskIds = [];
    const comboList = (combos && combos.length) ? combos : [{}];
    const includeConfig = comboList.length > 1;
    refPaths.forEach((refPath, i) => {
      comboList.forEach((combo) => {
        const taskId = id();
        taskIds.push(taskId);
        this.tasks.push({
          id: taskId,
          jobId,
          baseName,
          index: i + 1,
          productPath,
          refPath,
          prompt,
          promptKey,
          provider,
          outputDir,
          axisValues: { ...combo },
          includeConfig,
          attempt: 1,
          status: 'pending',
          outPath: null,
          error: null,
          startedAt: null,
          finishedAt: null,
        });
      });
    });
    this.jobs.push({
      id: jobId,
      baseName,
      productPath,
      taskIds,
      promptKey,
      provider,
      combos: comboList,
      createdAt: Date.now(),
    });
    this._emitUpdate();
    this._tick();
    return jobId;
  }

  retry(taskIds) {
    let any = false;
    for (const tid of taskIds) {
      const t = this.tasks.find(x => x.id === tid);
      if (!t) continue;
      if (t.status === 'running' || t.status === 'pending') continue;
      t.attempt += 1;
      t.status = 'pending';
      t.error = null;
      t.startedAt = null;
      t.finishedAt = null;
      any = true;
    }
    if (any) {
      this._emitUpdate();
      this._tick();
    }
  }

  getJobTasks(jobId) {
    return this.tasks.filter(t => t.jobId === jobId);
  }

  getJob(jobId) {
    return this.jobs.find(j => j.id === jobId);
  }

  state() {
    return { tasks: this.tasks, jobs: this.jobs, concurrency: this.concurrency };
  }

  _emitUpdate() {
    this.emit('update', this.state());
  }

  _tick() {
    if (!this._executor) return;
    while (this.running < this.concurrency) {
      const next = this.tasks.find(t => t.status === 'pending');
      if (!next) return;
      this._run(next);
    }
  }

  async _run(task) {
    task.status = 'running';
    task.startedAt = Date.now();
    this.running++;
    this._emitUpdate();
    try {
      const outPath = await this._executor(task);
      task.outPath = outPath;
      task.status = 'done';
    } catch (e) {
      task.status = 'error';
      task.error = (e && (e.message || String(e))) || 'Erreur inconnue';
    } finally {
      task.finishedAt = Date.now();
      this.running--;
      this._emitUpdate();
      this._tick();
    }
  }
}

module.exports = { JobQueue };
