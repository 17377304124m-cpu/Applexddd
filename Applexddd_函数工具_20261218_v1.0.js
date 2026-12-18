(function () {
  'use strict';

  const preset = document.getElementById('function-preset');
  const expression = document.getElementById('function-expression');
  const keys = document.getElementById('function-keys');
  const ranges = ['x-min', 'x-max', 'y-min', 'y-max'].map(name => document.getElementById('function-' + name));
  const preview = document.getElementById('function-preview');
  const feedback = document.getElementById('function-feedback');
  const download = document.getElementById('function-download');
  const saveFeedback = document.getElementById('function-save-feedback');
  const savePreview = document.getElementById('function-save-preview');
  const saveDialog = document.getElementById('function-save-dialog');
  const saveImage = document.getElementById('function-save-image');
  const saveLink = document.getElementById('function-save-link');
  const settingsToggle = document.getElementById('function-settings-toggle');
  const settings = document.getElementById('function-settings');
  const background = document.getElementById('function-background');
  const colorField = document.getElementById('function-color-field');
  const color = document.getElementById('function-color');
  const grid = document.getElementById('function-grid');

  const context = preview.getContext('2d');
  const { width, height } = preview;
  let png;

  function drawLine(x1, y1, x2, y2) {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }

  function tickValues(min, max, step) {
    const values = [];
    for (let index = Math.ceil(min / step); index <= Math.floor(max / step); index++) {
      values.push(Number((index * step).toPrecision(12)));
    }
    return values;
  }

  function render() {
    if (png) {
      const { url } = png;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      png = null;
    }
    download.disabled = true;
    savePreview.hidden = true;
    saveFeedback.textContent = '';
    feedback.textContent = '';
    expression.removeAttribute('aria-invalid');
    if (!context) {
      feedback.textContent = '当前浏览器无法绘制函数图像。';
      return;
    }

    const transparent = background.value === 'transparent';
    const fill = background.value === 'color' ? color.value : '#ffffff';
    preview.parentElement.toggleAttribute('data-transparent', transparent);
    context.clearRect(0, 0, width, height);
    if (!transparent) {
      context.fillStyle = fill;
      context.fillRect(0, 0, width, height);
    }

    const [xMin, xMax, yMin, yMax] = ranges.map(input => input.valueAsNumber);
    if (![xMin, xMax, yMin, yMax].every(value => Number.isFinite(value) && Math.abs(value) <= 1e6)
        || xMax - xMin < .001 || yMax - yMin < .001) {
      preview.setAttribute('aria-label', '函数图像，坐标范围无效');
      feedback.textContent = '请在 ±1000000 内填写坐标，上限至少比下限大 0.001。';
      return;
    }
    let fn;
    try {
      fn = FunctionPlot.compile(expression.value);
    } catch (error) {
      preview.setAttribute('aria-label', '函数图像，表达式无效');
      expression.setAttribute('aria-invalid', 'true');
      feedback.textContent = error.message;
      return;
    }

    const bounds = { xMin, xMax, yMin, yMax };
    const segments = FunctionPlot.sample(fn, bounds, 1600);
    const scale = Math.min((width - 220) / (xMax - xMin), (height - 156) / (yMax - yMin));
    const left = (width - (xMax - xMin) * scale) / 2;
    const right = width - left;
    const top = (height - (yMax - yMin) * scale) / 2;
    const bottom = height - top;
    const toX = x => left + (x - xMin) * scale;
    const toY = y => top + (yMax - y) * scale;
    const xAxis = Math.max(top, Math.min(bottom, toY(0)));
    const yAxis = Math.max(left, Math.min(right, toX(0)));

    const channels = fill.slice(1).match(/../g).map(channel => parseInt(channel, 16));
    const dark = !transparent && .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2] < 145;
    const ink = dark ? '#f5f7fb' : '#223047';
    const curve = dark ? '#9fcbff' : '#1c58c8';
    const gridInk = dark ? 'rgba(235,242,252,.29)' : 'rgba(80,105,140,.25)';
    const targetStep = 120 / scale;
    const magnitude = 10 ** Math.floor(Math.log10(targetStep));
    const step = [1, 2, 5, 10].find(value => value * magnitude >= targetStep) * magnitude;
    const xTicks = tickValues(xMin, xMax, step);
    const yTicks = tickValues(yMin, yMax, step);

    context.lineCap = 'round';
    context.lineJoin = 'round';
    if (grid.checked) {
      context.strokeStyle = gridInk;
      context.lineWidth = 3;
      xTicks.forEach(value => drawLine(toX(value), top, toX(value), bottom));
      yTicks.forEach(value => drawLine(left, toY(value), right, toY(value)));
    }

    context.strokeStyle = ink;
    context.fillStyle = ink;
    context.lineWidth = 5;
    drawLine(left, xAxis, right + 18, xAxis);
    drawLine(yAxis, bottom, yAxis, top - 18);
    drawLine(right + 18, xAxis, right - 2, xAxis - 11);
    drawLine(right + 18, xAxis, right - 2, xAxis + 11);
    drawLine(yAxis, top - 18, yAxis - 11, top + 2);
    drawLine(yAxis, top - 18, yAxis + 11, top + 2);

    context.save();
    context.beginPath();
    context.rect(left, top, right - left, bottom - top);
    context.clip();
    context.strokeStyle = curve;
    context.lineWidth = 8;
    context.beginPath();
    segments.forEach(segment => {
      context.moveTo(toX(segment[0].x), toY(segment[0].y));
      for (let index = 1; index < segment.length; index++) {
        context.lineTo(toX(segment[index].x), toY(segment[index].y));
      }
    });
    context.stroke();
    context.restore();

    function drawTickLabel(value, x, y, maxWidth) {
      if (!transparent) {
        context.save();
        context.strokeStyle = fill;
        context.lineWidth = 8;
        context.strokeText(String(value), x, y, maxWidth);
        context.restore();
      }
      context.fillText(String(value), x, y, maxWidth);
    }

    context.font = '44px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'top';
    xTicks.forEach(value => {
      const x = toX(value);
      drawLine(x, xAxis - 7, x, xAxis + 7);
      drawTickLabel(value, x - (value === 0 ? 18 : 0), xAxis + 13, 105);
    });
    context.textAlign = 'right';
    context.textBaseline = 'middle';
    yTicks.filter(value => value !== 0).forEach(value => {
      const y = toY(value);
      drawLine(yAxis - 7, y, yAxis + 7, y);
      drawTickLabel(value, yAxis - 13, y, 94);
    });
    context.font = 'italic 53px system-ui, sans-serif';
    context.textAlign = 'left';
    context.fillText('x', right + 29, xAxis);
    context.fillText('y', yAxis + 18, top - 28);

    const equation = expression.value.trim().replace(/^y\s*=\s*/i, '');
    preview.setAttribute('aria-label', '函数图像，y = ' + equation);
    download.disabled = !segments.length;
    if (!segments.length) feedback.textContent = '当前坐标范围内没有可见的函数曲线。';
  }

  preset.addEventListener('change', function () {
    if (preset.value) expression.value = preset.value;
    else {
      expression.focus();
      expression.select();
    }
    render();
  });
  expression.addEventListener('input', function () {
    const choice = Array.from(preset.options).find(option => option.value === expression.value.trim());
    preset.value = choice?.value || '';
    render();
  });
  keys.addEventListener('pointerdown', function (event) {
    if (document.activeElement === expression && event.target.closest('button')) event.preventDefault();
  });
  keys.addEventListener('click', function (event) {
    const key = event.target.closest('button');
    if (!key) return;

    const { selectionStart: start, selectionEnd: end, value, maxLength } = expression;
    const { insert, wrap, prefix } = key.dataset;
    if (prefix) {
      if (/^\s*y\s*=/i.test(value.normalize('NFKC')) || value.length + prefix.length > maxLength) return;
      expression.setRangeText(prefix, 0, 0, 'preserve');
      expression.setSelectionRange(start + prefix.length, end + prefix.length);
    } else {
      const text = wrap ? wrap + value.slice(start, end) + ')' : insert;
      if (value.length - (end - start) + text.length > maxLength) return;
      expression.setRangeText(text, start, end, 'end');
      if (wrap && start === end) {
        const inside = start + wrap.length;
        expression.setSelectionRange(inside, inside);
      }
    }
    expression.dispatchEvent(new Event('input', { bubbles: true }));
  });
  ranges.forEach(input => input.addEventListener('input', render));
  grid.addEventListener('change', render);
  color.addEventListener('input', render);
  background.addEventListener('change', function () {
    colorField.hidden = background.value !== 'color';
    render();
  });
  settingsToggle.addEventListener('click', function () {
    settings.hidden = !settings.hidden;
    settingsToggle.setAttribute('aria-expanded', String(!settings.hidden));
  });
  function preparePng() {
    if (png) return png;
    const now = new Date();
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('');
    const image = preview.toDataURL('image/png');
    const prefix = 'data:image/png;base64,';
    if (!image.startsWith(prefix)) throw new Error('无法生成 PNG。');
    const bytes = Uint8Array.from(atob(image.slice(prefix.length)), character => character.charCodeAt(0));
    const file = new File([bytes], 'Applexddd_函数图像_' + day + '_v1.0.png', { type: 'image/png' });
    png = { file, image, url: URL.createObjectURL(file), transparent: background.value === 'transparent' };
    return png;
  }

  function showSavePreview(output) {
    saveImage.src = output.image;
    saveImage.parentElement.toggleAttribute('data-transparent', output.transparent);
    saveLink.href = output.url;
    saveLink.download = output.file.name;
    AppDialogs.showModal(saveDialog);
  }

  download.addEventListener('click', async function () {
    saveFeedback.textContent = '';
    let output;
    try {
      output = preparePng();
    } catch {
      saveFeedback.textContent = '无法生成 PNG，请重试。';
      return;
    }
    savePreview.hidden = false;
    if (matchMedia('(pointer: coarse)').matches) {
      const sharing = { files: [output.file] };
      try {
        if (navigator.canShare?.(sharing)) {
          await navigator.share(sharing);
          return;
        }
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
      showSavePreview(output);
      return;
    }
    const link = document.createElement('a');
    link.href = output.url;
    link.download = output.file.name;
    link.target = '_blank';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  });
  savePreview.addEventListener('click', function () { if (png) showSavePreview(png); });
  document.getElementById('function-save-close').addEventListener('click', function () { saveDialog.close(); });
  saveDialog.addEventListener('close', function () {
    saveImage.removeAttribute('src');
    saveLink.removeAttribute('href');
  });
  render();
})();
