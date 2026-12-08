(function (root) {
  'use strict';

  var scheduleDate = typeof module === 'object' && module.exports
    ? require('./Applexddd_课表日期_20261119_v1.0.js') : root.ScheduleDate;
  var weekdays = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7 };
  var colors = ['green', 'orange', 'red', 'teal'];
  var numberList = '\\d+(?:\\s*[-–—~～至]\\s*\\d+)?(?:\\s*[,，、]\\s*\\d+(?:\\s*[-–—~～至]\\s*\\d+)?)*';

  function normalize(text) {
    return String(text || '').normalize('NFKC')
      .replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1')
      .replace(/(\d)\s*一\s*(?=\d)/g, '$1-')
      .replace(/\s*([:：,，、;；\-–—~～])\s*/g, '$1')
      .replace(/第\s+(?=\d)/g, '第').replace(/(\d)\s+(?=[节周])/g, '$1').trim();
  }

  function dayNumber(value) {
    var text = normalize(value).replace(/星期|礼拜|周|[:：\s]/g, '');
    return weekdays[text] || (/^[1-7]$/.test(text) ? Number(text) : 0);
  }

  function rangeText(value) {
    return normalize(value).replace(/^第\s*/, '').replace(/(\d)[节周]/g, '$1');
  }

  function readTimeRange(text) {
    var range = text.match(/(?:^|[^\d:])([0-9OoIl]{1,2}[:.][0-9OoIl]{2})\s*[-–—~～至到]\s*([0-9OoIl]{1,2}[:.][0-9OoIl]{2})(?!\d)/);
    if (!range) return null;
    var clocks = range.slice(1).map(function (clock) {
      return clock.replace(/\./g, ':').replace(/[Oo]/g, '0').replace(/[Il]/g, '1');
    });
    return scheduleDate.normalizeTimeRange(clocks.join('-'));
  }

  function newRow(day) {
    return { name: '', teacher: '', day: day || 0, periodsText: '', weeksText: '', room: '' };
  }

  function fieldsFromLine(line) {
    var fields = {};
    var labels = /(课程名称|课程名|课程|名称|星期|上课日|节次|节数|周次|教学周|教室|上课地点|地点|授课教师|任课教师|教师|老师|上课时间|时间)[:：]/g;
    var matches = Array.from(line.matchAll(labels));
    matches.forEach(function (match, index) {
      var value = line.slice(match.index + match[0].length, index + 1 < matches.length ? matches[index + 1].index : line.length).trim();
      var label = match[1];
      if (/课程|名称/.test(label)) fields.name = value;
      else if (/星期|上课日/.test(label)) fields.day = dayNumber(value);
      else if (/节次|节数/.test(label)) fields.periodsText = rangeText(value);
      else if (/周次|教学周/.test(label)) fields.weeksText = rangeText(value);
      else if (/教室|地点/.test(label)) fields.room = value;
      else if (/时间/.test(label)) fields.time = readTimeRange(value) || '';
      else fields.teacher = value;
    });
    if (!matches.length) {
      var day = line.match(/(?:星期|礼拜|周)([一二三四五六日天1-7])/);
      var periods = line.match(new RegExp('第?(' + numberList + ')\\s*节'));
      var weeks = line.match(new RegExp('第?(' + numberList + ')\\s*(?:周(?:\\s*[(]?[单双](?:周)?[)]?)?|[(]?[单双]周[)]?)'));
      if (day) fields.day = dayNumber(day[1]);
      if (periods) fields.periodsText = rangeText(periods[0]);
      if (weeks) fields.weeksText = rangeText(weeks[0]);
      var time = readTimeRange(line);
      if (time) fields.time = time;
    }
    return fields;
  }

  function parseLines(lines, impliedDay) {
    var rows = [];
    var current = null;
    lines.forEach(function (raw) {
      var line = normalize(raw);
      if (!line) return;
      var fields = fieldsFromLine(line);
      if (!Object.prototype.hasOwnProperty.call(fields, 'name') && (/(?:课程表|课表)$/.test(line) || /^\d{4}.*(?:学年|学期|校区)/.test(line))) return;
      if (Object.prototype.hasOwnProperty.call(fields, 'name')) {
        if (current) rows.push(current);
        current = newRow(impliedDay);
      }
      if (Object.keys(fields).length) {
        if (!current) {
          if (!fields.periodsText && !fields.weeksText) return;
          current = newRow(impliedDay);
        }
        Object.keys(fields).forEach(function (key) { current[key] = fields[key]; });
        return;
      }
      if (/^(?:(?:星期|节次|周次|课程名称|课程|时间|教室|教师)\s*)+$/.test(line) || /^\d{1,2}:\d{2}/.test(line)) return;
      if (/^第\d+(?:-\d+)?$/.test(line)) return;
      if (!current) {
        current = newRow(impliedDay);
        current.name = line;
      } else if (/^[A-Za-z]+[\d-]*\d(?:[A-Za-z\d-]*)$/.test(line)) {
        current.room = line;
      } else {
        rows.push(current);
        current = newRow(impliedDay);
        current.name = line;
      }
    });
    if (current) rows.push(current);
    return rows;
  }

  function ocrLines(data) {
    var lines = [];
    (data.blocks || []).forEach(function (block) {
      (block.paragraphs || []).forEach(function (paragraph) {
        (paragraph.lines || []).forEach(function (line) { if (line.bbox) lines.push(line); });
      });
    });
    return lines;
  }

  function columnHeaders(lines) {
    var candidates = [];
    lines.forEach(function (line) {
      var words = (line.words || []).filter(function (word) { return word.bbox; });
      var text = '';
      var positions = [];
      words.forEach(function (word) {
        var compact = String(word.text || '').replace(/\s/g, '');
        positions.push({ start: text.length, end: text.length + compact.length, box: word.bbox });
        text += compact;
      });
      if (!words.length) {
        text = normalize(line.text).replace(/\s/g, '');
        positions = [{ start: 0, end: text.length, box: line.bbox }];
      }
      Array.from(text.matchAll(/(?:星期|礼拜|周)([一二三四五六日天1-7])/g)).forEach(function (match) {
        var boxes = positions.filter(function (position) { return position.end > match.index && position.start < match.index + match[0].length; });
        if (!boxes.length) return;
        var x0 = Math.min.apply(null, boxes.map(function (position) { return position.box.x0; }));
        var x1 = Math.max.apply(null, boxes.map(function (position) { return position.box.x1; }));
        candidates.push({ day: dayNumber(match[1]), x: (x0 + x1) / 2, width: x1 - x0, y: (line.bbox.y0 + line.bbox.y1) / 2, bottom: line.bbox.y1 });
      });
    });
    var groups = [];
    candidates.forEach(function (candidate) {
      var group = groups.filter(function (items) { return Math.abs(items[0].y - candidate.y) <= 10; })[0];
      if (group) group.push(candidate);
      else groups.push([candidate]);
    });
    groups = groups.map(function (group) {
      return group.filter(function (item, index) { return group.findIndex(function (other) { return other.day === item.day; }) === index; });
    }).sort(function (a, b) { return b.length - a.length; });
    if (!groups.length || groups[0].length < 2) return [];
    var headers = groups[0].sort(function (a, b) { return a.x - b.x; });
    if (headers.some(function (header, index) { return index && header.x <= headers[index - 1].x; })) return [];
    return headers;
  }

  function prepareGrid(canvas) {
    var width = canvas.width;
    var height = canvas.height;
    if (width < 200 || height < 160) return null;
    var context = canvas.getContext('2d');
    var image = context.getImageData(0, 0, width, height);
    var pixels = image.data;
    var gray = new Uint8Array(width * height);
    for (var index = 0; index < gray.length; index++) {
      var offset = index * 4;
      gray[index] = (pixels[offset] * 3 + pixels[offset + 1] * 6 + pixels[offset + 2]) / 10;
    }
    var probe = Math.min(4, Math.max(2, Math.round(width / 550)));
    var maxColumnGap = Math.max(3 * probe, Math.round(height * 0.025));

    function hasStroke(index, stride) {
      var center = gray[index];
      var before = gray[index - stride * probe] - center;
      var after = gray[index + stride * probe] - center;
      return (before > 12 && after > 12) || (before < -12 && after < -12);
    }

    function measure(position, start, end, vertical) {
      var stride = vertical ? 1 : width;
      var count = 0;
      var first = end;
      var last = start;
      var best = { position: position, count: 0, first: first, last: last };
      for (var cross = start; cross < end; cross++) {
        var index = vertical ? cross * width + position : position * width + cross;
        if (!hasStroke(index, stride)) continue;
        // An unrelated title or footer may leave ink at the same x coordinate as a divider.
        if (vertical && count && cross - last > maxColumnGap) {
          if (count > best.count) best = { position: position, count: count, first: first, last: last };
          count = 0;
        }
        if (!count) first = cross;
        count++;
        last = cross;
      }
      return count > best.count ? { position: position, count: count, first: first, last: last } : best;
    }

    function addRule(rules, rule) {
      var previous = rules[rules.length - 1];
      if (previous && rule.position - previous.end <= probe) {
        previous.end = rule.position;
        if (rule.count > previous.best.count) previous.best = rule;
      } else rules.push({ end: rule.position, best: rule });
    }

    var vertical = [];
    for (var x = probe; x < width - probe; x++) {
      var rule = measure(x, 0, height, true);
      if (rule.count >= height * 0.32 && rule.count >= (rule.last - rule.first) * 0.66) addRule(vertical, rule);
    }
    var tolerance = Math.max(10, Math.round(height * 0.045));
    var aligned = vertical.map(function (item) {
      return vertical.filter(function (other) {
        return Math.abs(item.best.first - other.best.first) <= tolerance &&
          Math.abs(item.best.last - other.best.last) <= tolerance;
      }).map(function (candidate) { return candidate.best; });
    }).sort(function (a, b) { return b.length - a.length; })[0];
    if (!aligned || aligned.length < 3 || aligned.length > 10) return null;
    var columns = aligned.map(function (item) { return item.position; });
    var left = columns[0];
    var right = columns[columns.length - 1];
    var top = aligned[Math.floor(aligned.length / 2)].first;
    var bottom = aligned[Math.floor(aligned.length / 2)].last;
    var leftColumnWidth = columns[1] - left;
    var horizontal = [];
    for (var y = Math.max(probe, top - tolerance); y <= Math.min(height - probe - 1, bottom + tolerance); y++) {
      var rowRule = measure(y, left + probe, right - probe, false);
      var periodRule = measure(y, left + probe, columns[1] - probe, false);
      if (rowRule.count >= (right - left) * 0.25 || periodRule.count >= leftColumnWidth * 0.7) addRule(horizontal, rowRule);
    }
    var rows = horizontal.map(function (item) { return item.best.position; });
    if (rows.length < 3 || rows.length > 17 ||
        columns.some(function (column, position) { return position && column - columns[position - 1] < 20; }) ||
        rows.some(function (row, position) { return position && row - rows[position - 1] < 14; })) return null;

    var horizontalEdges = columns.slice(1).map(function (end, columnIndex) {
      var start = columns[columnIndex];
      return rows.map(function (boundary) {
        return measure(boundary, start + probe, end - probe, false).count >= (end - start - 2 * probe) * 0.53;
      });
    });
    // Remove only thin rules. Keeping the source coordinates lets OCR boxes map back to merged cells.
    function erase(position, start, end, verticalRule) {
      var stride = verticalRule ? 1 : width;
      for (var cross = start; cross < end; cross++) {
        var index = verticalRule ? cross * width + position : position * width + cross;
        if (!hasStroke(index, stride)) continue;
        var side = (index + stride * probe) * 4;
        for (var step = -probe + 1; step < probe; step++) {
          var pixel = (index + stride * step) * 4;
          if (Math.abs(gray[pixel / 4] - gray[index]) > 11) continue;
          pixels[pixel] = pixels[side];
          pixels[pixel + 1] = pixels[side + 1];
          pixels[pixel + 2] = pixels[side + 2];
        }
      }
    }
    columns.forEach(function (column) { erase(column, rows[0], rows[rows.length - 1] + 1, true); });
    rows.forEach(function (row) { erase(row, left, right + 1, false); });
    if (gray[(rows[0] + probe * 3) * width + left + probe * 3] < 105) {
      for (var pixel = 0; pixel < pixels.length; pixel += 4) {
        pixels[pixel] = 255 - pixels[pixel]; pixels[pixel + 1] = 255 - pixels[pixel + 1]; pixels[pixel + 2] = 255 - pixels[pixel + 2];
      }
    }
    context.putImageData(image, 0, 0);
    return { canvas: canvas, columns: columns, rows: rows, horizontalEdges: horizontalEdges };
  }

  function gridText(words) {
    var groups = [];
    words.slice().sort(function (a, b) {
      return (a.bbox.y0 + a.bbox.y1) - (b.bbox.y0 + b.bbox.y1) || a.bbox.x0 - b.bbox.x0;
    }).forEach(function (word) {
      var last = groups[groups.length - 1];
      var box = word.bbox;
      if (last && Math.min(last.box.y1, box.y1) - Math.max(last.box.y0, box.y0) >= (box.y1 - box.y0) * 0.47) last.words.push(word);
      else groups.push({ box: box, words: [word] });
    });
    return groups.map(function (group) {
      var inOrder = group.words.sort(function (a, b) { return a.bbox.x0 - b.bbox.x0; });
      var texts = inOrder.map(function (word) { return word.text.trim(); });
      // OCR can turn a narrow stray mark between the week numbers and their unit into a Han character.
      var mark = inOrder[1];
      if (inOrder.length === 3 && new RegExp('^第?' + numberList + '$').test(normalize(texts[0])) &&
          /^[\u3400-\u9fff]$/.test(texts[1]) && !/^[单双]$/.test(texts[1]) && texts[2] === '周' &&
          mark.confidence < 55 && mark.bbox.x1 - mark.bbox.x0 < (inOrder[2].bbox.x1 - inOrder[2].bbox.x0) * 0.4) {
        texts.splice(1, 1);
      }
      return normalize(texts.join(' '));
    }).filter(Boolean);
  }

  function gridCourse(lines, day) {
    var record = newRow(day);
    var name = [];
    var detail = false;
    lines.forEach(function (line) {
      var fields = fieldsFromLine(line);
      if (Object.keys(fields).length) {
        if (fields.name) { name = [fields.name]; delete fields.name; }
        if (Object.keys(fields).length) detail = true;
        // The validated column header is more reliable than characters inside a course name.
        delete fields.day;
        Object.assign(record, fields);
        var rangeAt = line.search(/第?\d+[\d,、~～至\-–—\s]*(?:节|周)/);
        if (!detail || rangeAt <= 0 || name.length) return;
        var title = line.slice(0, rangeAt).trim().replace(/[(\[]$/, '');
        if (/[\u3400-\u9fffA-Za-z]/.test(title) && !/[:：]/.test(title)) name.push(title);
      } else if (/^[A-Za-z]{1,3}-?\d{2,5}[A-Za-z]?$/.test(line) && (detail || name.length)) {
        if (!record.room) record.room = line;
      } else if (new RegExp('^第?' + numberList + '\\s*[^\\d]{0,3}[周节]$').test(line)) {
        detail = true;
      } else if (!detail && /[\u3400-\u9fffA-Za-z]/.test(line)) name.push(line);
    });
    record.name = normalize(name.join(' '));
    return record;
  }

  function parseGrid(lines, grid) {
    if (!grid) return null;
    var columns = grid.columns;
    var rows = grid.rows;
    function axisIndex(value, cuts) {
      return cuts.findIndex(function (cut, index) { return value >= cut && value < cuts[index + 1]; });
    }
    var cells = columns.slice(1).map(function () {
      return rows.slice(1).map(function () { return []; });
    });
    lines.forEach(function (line) {
      var words = (line.words || []).filter(function (word) { return word.bbox; });
      if (!words.length) words = [line];
      words.forEach(function (word) {
        var box = word.bbox;
        var column = axisIndex((box.x0 + box.x1) / 2, columns);
        var row = axisIndex((box.y0 + box.y1) / 2, rows);
        if (column !== -1 && row !== -1 && word.text) cells[column][row].push(word);
      });
    });
    var header = rows.slice(1, 4).map(function (cut, row) {
      var labeled = 0;
      var matches = cells.flatMap(function (column, index) {
        if (!index) return [];
        var text = gridText(column[row]).join('').replace(/\s/g, '');
        var label = text.match(/^(?:(星期|礼拜|周))?([一二三四五六日天1-7])$/);
        if (!label) return [];
        if (label[1]) labeled++;
        return [[index, dayNumber(label[2])]];
      });
      return { row: row, matches: matches, labeled: labeled };
    }).sort(function (a, b) { return b.labeled - a.labeled || b.matches.length - a.matches.length; })[0];
    if (!header || header.labeled < 2 && header.matches.length < 3) return null;
    var days = new Map(header.matches);
    if (new Set(days.values()).size !== days.size) return null;
    var headerRow = header.row;
    var shift = header.matches[0][1] - header.matches[0][0];
    if (columns.length - 2 >= 5 && header.matches.every(function (pair) { return pair[1] - pair[0] === shift; })) {
      for (var columnIndex = 1; columnIndex < columns.length - 1; columnIndex++) {
        if (columnIndex + shift >= 1 && columnIndex + shift <= 7) days.set(columnIndex, columnIndex + shift);
      }
    }
    var periods = [];
    var periodRanges = [];
    var periodTimes = {};
    for (var rowIndex = headerRow + 1; rowIndex < rows.length - 1; rowIndex++) {
      var text = gridText(cells[0][rowIndex]).join(' ');
      var label = fieldsFromLine(text).periodsText || (text.match(/^(\d{1,2})(?=\s|$)/) || [])[1];
      var chinese = text.match(/^第?([一二三四五六七八九十]{1,2})节/);
      if (!label && chinese) label = String('一 二 三 四 五 六 七 八 九 十 十一 十二'.split(' ').indexOf(chinese[1]) + 1);
      var numbers = parseNumbers(label, 12, false);
      periodRanges[rowIndex] = numbers;
      var time = readTimeRange(text);
      if (time) {
        periods[rowIndex] = time;
        if (numbers?.length === 1) periodTimes[numbers[0]] = time;
      }
    }
    // Interpolate a missing printed period only between consistent, consecutive numerical anchors.
    for (var start = headerRow + 1; start < periodRanges.length; start++) {
      if (periodRanges[start]?.length !== 1) continue;
      var next = start + 1;
      while (next < periodRanges.length && !periodRanges[next]) next++;
      if (periodRanges[next]?.length !== 1 || periodRanges[next][0] - periodRanges[start][0] !== next - start) continue;
      for (var missing = start + 1; missing < next; missing++) {
        var number = periodRanges[start][0] + missing - start;
        periodRanges[missing] = [number];
        if (periods[missing]) periodTimes[number] = periods[missing];
      }
    }
    var courses = [];
    Array.from(days).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (pair) {
      var index = pair[0];
      for (var row = headerRow + 1; row < rows.length - 1;) {
        var end = row + 1;
        while (end < rows.length - 1 && !grid.horizontalEdges[index][end]) end++;
        var words = cells[index].slice(row, end).flat();
        var record = gridCourse(gridText(words), pair[1]);
        if (record.name) {
          var covered = periodRanges.slice(row, end);
          if (!record.periodsText && covered.length === end - row && Array.from(covered).every(Boolean)) {
            record.periodsText = formatRanges(covered.flat());
          }
          var coursePeriods = parseNumbers(record.periodsText, 12, false);
          if (!record.time && coursePeriods?.every(function (value, position) {
            return !position || value === coursePeriods[position - 1] + 1;
          })) {
            var firstTime = periodTimes[coursePeriods[0]];
            var lastTime = periodTimes[coursePeriods[coursePeriods.length - 1]];
            var bandPeriods = covered.flat().filter(Boolean);
            if (bandPeriods.length && bandPeriods[0] === coursePeriods[0] && bandPeriods.at(-1) === coursePeriods.at(-1)) {
              firstTime = firstTime || periods[row];
              lastTime = lastTime || periods[end - 1];
            }
            if (firstTime && lastTime) {
              var range = scheduleDate.normalizeTimeRange(firstTime.split('–')[0] + '–' + lastTime.split('–')[1]);
              if (range) record.time = range;
            }
          }
          courses.push(record);
        }
        row = end;
      }
    });
    return courses.length ? { rows: courses, periodTimes: periodTimes } : null;
  }

  function parseScreenshot(data, grid) {
    data = data || {};
    var lines = ocrLines(data);
    var table = parseGrid(lines, grid);
    if (table) return table;
    var headers = columnHeaders(lines);
    if (!headers.length) return { rows: parseLines(String(data.text || '').split(/\r?\n/), 0), periodTimes: {} };
    var bottom = Math.max.apply(null, headers.map(function (header) { return header.bottom; }));
    var columns = headers.map(function () { return []; });
    var periodLabels = [];
    var left = headers[0].x - (headers[1].x - headers[0].x) / 2 + headers[0].width / 2;
    var last = headers.length - 1;
    var right = headers[last].x + (headers[last].x - headers[last - 1].x) / 2;
    lines.forEach(function (line) {
      if (line.bbox.y0 < bottom) return;
      var groups = headers.map(function () { return []; });
      var periodWords = [];
      var words = (line.words || []).filter(function (word) { return word.bbox; });
      if (!words.length) words = [{ text: line.text, bbox: line.bbox }];
      words.forEach(function (word) {
        var x = (word.bbox.x0 + word.bbox.x1) / 2;
        if (x < left) { periodWords.push(word); return; }
        if (x > right) return;
        var closest = 0;
        headers.forEach(function (header, index) {
          if (Math.abs(header.x - x) < Math.abs(headers[closest].x - x)) closest = index;
        });
        groups[closest].push(word);
      });
      if (periodWords.length) {
        periodWords.sort(function (a, b) { return a.bbox.x0 - b.bbox.x0; });
        periodLabels.push({ y: line.bbox.y0, text: periodWords.map(function (word) { return word.text; }).join(' ') });
      }
      groups.forEach(function (wordsInColumn, index) {
        if (!wordsInColumn.length) return;
        wordsInColumn.sort(function (a, b) { return a.bbox.x0 - b.bbox.x0; });
        columns[index].push({ y: line.bbox.y0, text: wordsInColumn.map(function (word) { return word.text; }).join(' ') });
      });
    });
    var rows = [];
    columns.forEach(function (column, index) {
      column.sort(function (a, b) { return a.y - b.y; });
      rows = rows.concat(parseLines(column.map(function (line) { return line.text; }), headers[index].day));
    });
    var periodTimes = {};
    var period = 0;
    periodLabels.sort(function (a, b) { return a.y - b.y; }).forEach(function (label) {
      var text = normalize(label.text);
      var number = text.match(/^(?:第\s*)?(\d{1,2})(?:\s*节|(?=\s|$))/);
      if (number) {
        period = Number(number[1]);
      } else if (!/^\d{1,2}:/.test(text)) {
        period = 0;
      }
      var time = readTimeRange(text);
      if (time && scheduleDate.periodTimes[period]) {
        periodTimes[period] = time;
        period = 0;
      }
    });
    return { rows: rows, periodTimes: periodTimes };
  }

  function validatePeriodTimes(values) {
    var times = {};
    var errors = [];
    Object.keys(scheduleDate.periodTimes).forEach(function (period) {
      var value = normalize(values[period]);
      if (!value) return;
      var time = scheduleDate.normalizeTimeRange(value);
      if (time) times[period] = time;
      else errors.push('第' + period + '节请填写有效的起止时间，如 08:30–09:10');
    });
    return { periodTimes: times, errors: errors };
  }

  function parseNumbers(value, maximum, allowParity) {
    var text = normalize(value).replace(/\s/g, '').replace(/^[第]/, '').replace(/[–—~～至]/g, '-').replace(/[，、；;]/g, ',');
    var parity = '';
    var parityMatch = text.match(/\(?([单双])(?:周)?\)?$/);
    if (parityMatch) {
      if (!allowParity) return null;
      parity = parityMatch[1];
      text = text.slice(0, parityMatch.index);
    }
    text = text.replace(allowParity ? /周$/ : /节$/, '');
    if (!/^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/.test(text)) return null;
    var numbers = [];
    var valid = text.split(',').every(function (part) {
      var bounds = part.split('-').map(Number);
      var start = bounds[0];
      var end = bounds.length > 1 ? bounds[1] : start;
      if (start < 1 || end > maximum || end < start) return false;
      for (var number = start; number <= end; number++) {
        if ((!parity || number % 2 === (parity === '单' ? 1 : 0)) && numbers.indexOf(number) === -1) numbers.push(number);
      }
      return true;
    });
    return valid && numbers.length ? numbers.sort(function (a, b) { return a - b; }) : null;
  }

  function validateRows(rows) {
    var errors = [];
    var courses = [];
    if (!Array.isArray(rows) || !rows.length) return { courses: [], errors: ['请至少保留一条课程后再导入'] };
    rows.forEach(function (row, index) {
      row = row || {};
      var prefix = '第' + (index + 1) + '条课程：';
      var name = String(row.name || '').trim();
      var day = Number(row.day);
      var periods = parseNumbers(row.periodsText, 12, false);
      var weeks = parseNumbers(row.weeksText, 60, true);
      var timeText = normalize(row.time);
      var time = scheduleDate.normalizeTimeRange(timeText);
      if (!name) errors.push(prefix + '请填写课程名称');
      if (!Number.isInteger(day) || day < 1 || day > 7) errors.push(prefix + '请选择星期一至星期日');
      if (!periods) errors.push(prefix + '节次应为1–12，可填写范围或用逗号分隔');
      if (!weeks) errors.push(prefix + '周次应为1–60，可填写范围、离散周次或单双周');
      if (timeText && !time) errors.push(prefix + '上课时间应为有效的起止时间，如 08:30–10:15');
      var course = { name: name, teacher: String(row.teacher || '').trim(), day: day, periods: periods, weeks: weeks, room: String(row.room || '').trim(), color: colors[index % colors.length] };
      if (time) course.time = time;
      courses.push(course);
    });
    return { courses: errors.length ? [] : courses, errors: errors };
  }

  function formatRanges(numbers) {
    if (!numbers.length) return '';
    var sorted = Array.from(new Set(numbers)).sort(function (a, b) { return a - b; });
    var parts = [];
    var start = sorted[0];
    var previous = start;
    sorted.slice(1).concat([null]).forEach(function (number) {
      if (number !== null && number === previous + 1) { previous = number; return; }
      parts.push(start === previous ? String(start) : start + '–' + previous);
      start = number;
      previous = number;
    });
    return parts.join('、');
  }

  var api = {
    parseOcr: function (data, grid) { return parseScreenshot(data, grid).rows; },
    prepareGrid: prepareGrid,
    parseScreenshot: parseScreenshot,
    validateRows: validateRows,
    validatePeriodTimes: validatePeriodTimes,
    formatRanges: formatRanges
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScheduleImport = api;
})(typeof window === 'object' ? window : globalThis);
