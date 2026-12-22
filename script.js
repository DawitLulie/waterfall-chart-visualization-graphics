const canvas = document.getElementById("waterfallCanvas");
const ctx = canvas.getContext("2d");
const canvasContainer = document.getElementById("canvasContainer");

// References to page controls and summary/display elements updated by the script.
const arcToggle = document.getElementById("arcToggle");
const resetBtn = document.getElementById("resetBtn");
const addItemBtn = document.getElementById("addItemBtn");

const startValueInput = document.getElementById("startValueInput");
const startColorInput = document.getElementById("startColorInput");
const startError = document.getElementById("startError");
const finalValueDisplay = document.getElementById("finalValueDisplay");
const finalColorInput = document.getElementById("finalColorInput");

const itemList = document.getElementById("itemList");
const emptyMessage = document.getElementById("emptyMessage");

const summaryStart = document.getElementById("summaryStart");
const summaryIncrease = document.getElementById("summaryIncrease");
const summaryDecrease = document.getElementById("summaryDecrease");
const summaryFinal = document.getElementById("summaryFinal");

// Default colors and starting values used on load and reset.
const DEFAULT_START_VALUE = 1000;
const DEFAULT_START_COLOR = "#2563eb";
const DEFAULT_FINAL_COLOR = "#1e293b";
const INCREASE_COLOR = "#16a34a";
const DECREASE_COLOR = "#dc2626";
const ZERO_COLOR = "#64748b";

let startValue = DEFAULT_START_VALUE;
let startColor = DEFAULT_START_COLOR;
let finalColor = DEFAULT_FINAL_COLOR;
let showArcs = true;
let nextId = 6;

// Editable change items and the calculated bars passed to the canvas renderer.
let items = getDefaultItems();
let chartBars = [];

// Return a fresh copy of the default sample items.
function getDefaultItems() {
  return [
    { id: 1, label: "Sales", value: 500.5, color: INCREASE_COLOR, customColor: false },
    { id: 2, label: "Expenses", value: -200.25, color: DECREASE_COLOR, customColor: false },
    { id: 3, label: "Investment", value: 300, color: INCREASE_COLOR, customColor: false },
    { id: 4, label: "Transport", value: -150.5, color: DECREASE_COLOR, customColor: false },
    { id: 5, label: "Other Costs", value: -100, color: DECREASE_COLOR, customColor: false }
  ];
}

// Pick the default bar color based on the sign of the value.
function getColorForValue(value) {
  if (value > 0) return INCREASE_COLOR;
  if (value < 0) return DECREASE_COLOR;
  return ZERO_COLOR;
}

// Format numbers with commas, up to 4 decimals, and an optional plus sign.
function formatNumber(value, showSign) {
  const num = Math.abs(value) < 1e-9 ? 0 : value;
  const text = num.toLocaleString("en-US", { maximumFractionDigits: 4 });
  if (showSign && num > 0) return "+" + text;
  return text;
}

// Calculate the cumulative values for the starting, change, and final bars.
function calculateValues() {
  const steps = [];
  let runningTotal = startValue;
  let totalIncrease = 0;
  let totalDecrease = 0;

  // Add the starting balance bar anchored at zero.
  steps.push({
    label: "Starting Balance",
    value: startValue,
    type: "start",
    color: startColor,
    start: 0,
    end: startValue
  });

  // Process each intermediate change and update the running total.
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const prevTotal = runningTotal;
    runningTotal = runningTotal + item.value;
    // Clamp tiny floating-point leftovers (e.g., 0.3 - 0.1 - 0.2) to exact zero.
    if (Math.abs(runningTotal) < 1e-9) runningTotal = 0;

    // Classify the change for label placement, arc direction, and summary totals.
    let type = "zero";
    if (item.value > 0) {
      type = "increase";
      totalIncrease = totalIncrease + item.value;
    } else if (item.value < 0) {
      type = "decrease";
      totalDecrease = totalDecrease + item.value;
    }

    steps.push({
      label: item.label,
      value: item.value,
      type: type,
      color: item.color,
      start: prevTotal,
      end: runningTotal
    });
  }

  // Add the final auto-calculated total bar anchored at zero.
  steps.push({
    label: "Final Balance",
    value: runningTotal,
    type: "total",
    color: finalColor,
    start: 0,
    end: runningTotal
  });

  return { steps, totalIncrease, totalDecrease, finalValue: runningTotal };
}

// Find a simple Y-axis minimum, maximum, and tick step for the current data.
function getScale(steps) {
  let minVal = 0;
  let maxVal = 0;

  // Scan all bar endpoints so the axis covers both positive and negative totals.
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.start < minVal) minVal = s.start;
    if (s.end < minVal) minVal = s.end;
    if (s.start > maxVal) maxVal = s.start;
    if (s.end > maxVal) maxVal = s.end;
  }

  // Fall back to a default range when every value is zero.
  if (maxVal === minVal) {
    return { min: 0, max: 100, step: 20 };
  }

  // Add headroom so value labels do not touch the chart edges.
  const padding = (maxVal - minVal) * 0.15;
  if (maxVal > 0) maxVal = maxVal + padding;
  if (minVal < 0) minVal = minVal - padding;

  // Round the tick step and bounds to clean multiples of a power of 10.
  const rawStep = (maxVal - minVal) / 5;
  const power = Math.pow(10, Math.floor(Math.log10(rawStep)));
  let step = Math.ceil(rawStep / power) * power;

  const min = Math.floor(minVal / step) * step;
  const max = Math.ceil(maxVal / step) * step;

  return { min, max, step };
}

// Convert a data value to a Y coordinate inside the plot area.
function valueToY(value, scale, plotHeight) {
  const range = scale.max - scale.min;
  return plotHeight - ((value - scale.min) / range) * plotHeight;
}

// Prepare high-resolution canvas, compute bar coordinates, and draw every layer.
function drawChart() {
  // Set logical size and scale backing pixels by devicePixelRatio for sharpness.
  const width = Math.max(300, canvasContainer.clientWidth - 24);
  const height = window.innerWidth <= 640 ? 360 : 440;
  const dpr = window.devicePixelRatio || 1;

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // Reserve margins for axis numbers, bar value labels, and rotated categories.
  const scale = getScale(chartBars);
  const margin = { top: 40, right: 26, bottom: 78, left: 78 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;

  const slotWidth = plotWidth / chartBars.length;
  let barWidth = slotWidth * 0.58;
  if (barWidth > 72) barWidth = 72;
  if (barWidth < 12) barWidth = 12;

  // Compute each bar's pixel position and height inside the plot area.
  const bars = [];
  for (let i = 0; i < chartBars.length; i++) {
    const step = chartBars[i];
    const x = i * slotWidth + (slotWidth - barWidth) / 2;
    const topValue = Math.max(step.start, step.end);
    const bottomValue = Math.min(step.start, step.end);
    const y = valueToY(topValue, scale, plotHeight);
    const yBottom = valueToY(bottomValue, scale, plotHeight);

    bars.push({
      step: step,
      x: x,
      y: y,
      yBottom: yBottom,
      width: barWidth,
      height: yBottom - y,
      centerX: x + barWidth / 2,
      right: x + barWidth,
      endY: valueToY(step.end, scale, plotHeight)
    });
  }

  // Move origin to the top-left corner of the chart plot area.
  ctx.save();
  ctx.translate(margin.left, margin.top);

  // Draw layers back to front so bars and labels sit on top of connectors.
  drawGridLines(scale, plotWidth, plotHeight);
  drawAxes(scale, plotWidth, plotHeight);
  drawConnectors(bars);
  if (showArcs) {
    drawArcs(bars, slotWidth - barWidth);
  }
  drawBars(bars);
  drawLabels(bars, plotHeight, slotWidth);

  ctx.restore();
}

// Draw horizontal grid lines and Y-axis numbers.
function drawGridLines(scale, plotWidth, plotHeight) {
  ctx.font = "14px Arial";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  for (let val = scale.min; val <= scale.max + scale.step * 0.01; val += scale.step) {
    const y = valueToY(val, scale, plotHeight);

    ctx.beginPath();
    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 1;
    ctx.moveTo(0, y);
    ctx.lineTo(plotWidth, y);
    ctx.stroke();

    ctx.fillStyle = "#4b5563";
    ctx.fillText(formatNumber(val, false), -10, y);
  }
}

// Draw the X-axis, Y-axis, and a darker zero line when values go negative.
function drawAxes(scale, plotWidth, plotHeight) {
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 1.5;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, plotHeight);
  ctx.lineTo(plotWidth, plotHeight);
  ctx.stroke();

  if (scale.min < 0 && scale.max > 0) {
    const zeroY = valueToY(0, scale, plotHeight);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, zeroY);
    ctx.lineTo(plotWidth, zeroY);
    ctx.stroke();
  }
}

// Draw subtle dashed connector lines between consecutive cumulative levels.
function drawConnectors(bars) {
  ctx.save();
  ctx.strokeStyle = "#8593a6";
  ctx.lineWidth = 1.25;
  ctx.setLineDash([5, 4]);

  for (let i = 0; i < bars.length - 1; i++) {
    const current = bars[i];
    const next = bars[i + 1];

    ctx.beginPath();
    ctx.moveTo(current.right, current.endY);
    ctx.lineTo(next.x, current.endY);
    ctx.stroke();
  }

  ctx.restore();
}

// Draw curved arc connectors between steps using ctx.arc().
function drawArcs(bars, gapWidth) {
  if (gapWidth < 12) return;

  ctx.save();
  ctx.lineCap = "round";

  // Place each arc in the gap between consecutive bars so it avoids labels.
  for (let i = 0; i < bars.length - 1; i++) {
    const current = bars[i];
    const next = bars[i + 1];
    const midX = (current.right + next.x) / 2;
    const y = current.endY;

    // Keep arc radius proportional to the gap without crowding neighboring bars.
    let radius = gapWidth * 0.38;
    if (radius > 16) radius = 16;
    if (radius < 5) radius = 5;

    ctx.beginPath();
    ctx.lineWidth = 2.5;

    // Curve upward for increases, downward for decreases, and draw a circle for zero.
    if (next.step.type === "increase") {
      ctx.strokeStyle = next.step.color;
      ctx.arc(midX, y, radius, Math.PI, 0, false);
      ctx.stroke();
    } else if (next.step.type === "decrease") {
      ctx.strokeStyle = next.step.color;
      ctx.arc(midX, y, radius, Math.PI, 0, true);
      ctx.stroke();
    } else if (next.step.type === "total") {
      ctx.strokeStyle = next.step.color;
      ctx.arc(midX, y, radius, Math.PI, 0, next.step.end < 0);
      ctx.stroke();
    } else {
      ctx.strokeStyle = next.step.color;
      ctx.fillStyle = "#ffffff";
      ctx.arc(midX, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

// Draw each rectangular waterfall bar.
function drawBars(bars) {
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    const barHeight = bar.height < 2 ? 3 : bar.height;
    const barY = bar.height < 2 ? bar.y - 1.5 : bar.y;

    ctx.fillStyle = bar.step.color;
    ctx.fillRect(bar.x, barY, bar.width, barHeight);

    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 0.8;
    ctx.strokeRect(bar.x, barY, bar.width, barHeight);
  }
}

// Draw value labels and X-axis category labels.
function drawLabels(bars, plotHeight, slotWidth) {
  const rotateLabels = slotWidth < 96;

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    const step = bar.step;
    // Show a leading plus/minus sign only on intermediate change values.
    const isChange = step.type === "increase" || step.type === "decrease";
    const valueText = formatNumber(step.value, isChange);

    ctx.font = "bold 14px Arial";
    ctx.textAlign = "center";

    // Place decrease/negative labels below bars and increase/total labels above.
    if (step.type === "decrease" || step.end < 0) {
      ctx.textBaseline = "top";
      ctx.fillStyle = step.type === "decrease" ? DECREASE_COLOR : "#111827";
      const yPos = Math.min(bar.yBottom + 8, plotHeight - 18);
      ctx.fillText(valueText, bar.centerX, yPos);
    } else {
      ctx.textBaseline = "bottom";
      ctx.fillStyle = step.type === "increase" ? INCREASE_COLOR : "#111827";
      const yPos = Math.max(bar.y - 8, -14);
      ctx.fillText(valueText, bar.centerX, yPos);
    }

    ctx.font = step.type === "start" || step.type === "total" ? "bold 14px Arial" : "14px Arial";
    ctx.fillStyle = "#1f2937";

    // Rotate X-axis labels when columns are narrow so they do not overlap.
    if (rotateLabels) {
      ctx.save();
      ctx.translate(bar.centerX, plotHeight + 14);
      ctx.rotate(-0.45);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(step.label, 0, 0);
      ctx.restore();
    } else {
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(step.label, bar.centerX, plotHeight + 12);
    }
  }
}

// Update the summary boxes and final balance calculation display.
function updateSummary(data) {
  summaryStart.textContent = formatNumber(startValue, false);
  summaryIncrease.textContent = data.totalIncrease > 0 ? formatNumber(data.totalIncrease, true) : "0";
  summaryDecrease.textContent = data.totalDecrease < 0 ? formatNumber(data.totalDecrease, false) : "0";
  summaryFinal.textContent = formatNumber(data.finalValue, false);

  // Build the full equation displayed inside the Final Balance section.
  const startText = formatNumber(startValue, false);
  const incText = "+ " + formatNumber(data.totalIncrease, false);
  const decText = data.totalDecrease < 0
    ? "- " + formatNumber(Math.abs(data.totalDecrease), false)
    : "+ 0";
  finalValueDisplay.textContent =
    startText + " " + incText + " " + decText + " = " + formatNumber(data.finalValue, false);
}

// Recalculate values, refresh summary text, and redraw the chart.
function updateChart() {
  const result = calculateValues();
  chartBars = result.steps;
  updateSummary(result);
  drawChart();
}

// Build the list of editable item rows in the side panel.
function renderItems(focusId) {
  itemList.innerHTML = "";
  emptyMessage.hidden = items.length > 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    const li = document.createElement("li");
    li.className = "item-row";

    const controls = document.createElement("div");
    controls.className = "item-controls";

    // Build the editable inputs and delete button for this row.
    const labelInput = document.createElement("input");
    labelInput.type = "text";
    labelInput.value = item.label;
    labelInput.placeholder = "Category";

    const valueInput = document.createElement("input");
    valueInput.type = "number";
    valueInput.step = "any";
    valueInput.value = item.value;

    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.value = item.color;

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "delete-btn";
    deleteBtn.textContent = "×";
    deleteBtn.title = "Delete item";

    const errorMsg = document.createElement("p");
    errorMsg.className = "error-text";
    errorMsg.hidden = true;

    // Validate category name and re-check the number field before redrawing.
    labelInput.addEventListener("input", function () {
      if (labelInput.value.trim() === "") {
        li.classList.add("invalid");
        errorMsg.textContent = "Category name cannot be empty.";
        errorMsg.hidden = false;
        return;
      }
      item.label = labelInput.value;
      const numText = valueInput.value.trim();
      if (numText === "" || !Number.isFinite(Number(numText))) {
        li.classList.add("invalid");
        errorMsg.textContent = "Please enter a valid finite number.";
        errorMsg.hidden = false;
      } else {
        li.classList.remove("invalid");
        errorMsg.hidden = true;
      }
      updateChart();
    });

    // Validate finite numbers, sync default sign color, and re-check the label.
    valueInput.addEventListener("input", function () {
      const rawValue = valueInput.value.trim();
      const parsed = Number(rawValue);
      if (rawValue === "" || !Number.isFinite(parsed)) {
        li.classList.add("invalid");
        errorMsg.textContent = "Please enter a valid finite number.";
        errorMsg.hidden = false;
        return;
      }
      item.value = parsed;
      if (!item.customColor) {
        item.color = getColorForValue(parsed);
        colorInput.value = item.color;
      }
      if (labelInput.value.trim() === "") {
        li.classList.add("invalid");
        errorMsg.textContent = "Category name cannot be empty.";
        errorMsg.hidden = false;
      } else {
        li.classList.remove("invalid");
        errorMsg.hidden = true;
      }
      updateChart();
    });

    // Save custom color so it persists across later value or label edits.
    colorInput.addEventListener("input", function () {
      item.color = colorInput.value;
      item.customColor = true;
      updateChart();
    });

    deleteBtn.addEventListener("click", function () {
      deleteItem(item.id);
    });

    // Assemble the row and append it to the item list.
    controls.appendChild(labelInput);
    controls.appendChild(valueInput);
    controls.appendChild(colorInput);
    controls.appendChild(deleteBtn);

    li.appendChild(controls);
    li.appendChild(errorMsg);
    itemList.appendChild(li);

    // Focus the label input immediately when a new item is added.
    if (focusId === item.id) {
      labelInput.focus();
      labelInput.select();
    }
  }
}

// Add a new editable chart item.
function addItem() {
  const newItem = {
    id: nextId++,
    label: "New Item",
    value: 100,
    color: INCREASE_COLOR,
    customColor: false
  };
  items.push(newItem);
  renderItems(newItem.id);
  updateChart();
}

// Remove an item by its ID and redraw the chart.
function deleteItem(id) {
  items = items.filter(function (item) {
    return item.id !== id;
  });
  renderItems();
  updateChart();
}

// Restore default data, colors, arc toggle, and panel state without reloading.
function resetChart() {
  // Restore default data values and arc visibility.
  startValue = DEFAULT_START_VALUE;
  startColor = DEFAULT_START_COLOR;
  finalColor = DEFAULT_FINAL_COLOR;
  items = getDefaultItems();
  nextId = 6;

  showArcs = true;
  arcToggle.checked = true;

  // Sync panel inputs with restored values and clear any error message.
  startValueInput.value = startValue;
  startColorInput.value = startColor;
  finalColorInput.value = finalColor;
  startError.hidden = true;

  renderItems();
  updateChart();
}

// Event listeners for top controls and fixed rows.
arcToggle.addEventListener("change", function () {
  showArcs = arcToggle.checked;
  drawChart();
});

addItemBtn.addEventListener("click", addItem);
resetBtn.addEventListener("click", resetChart);

startValueInput.addEventListener("input", function () {
  const rawValue = startValueInput.value.trim();
  const parsed = Number(rawValue);
  if (rawValue === "" || !Number.isFinite(parsed)) {
    startError.textContent = "Please enter a valid finite number.";
    startError.hidden = false;
    return;
  }
  startError.hidden = true;
  startValue = parsed;
  updateChart();
});

startColorInput.addEventListener("input", function () {
  startColor = startColorInput.value;
  updateChart();
});

finalColorInput.addEventListener("input", function () {
  finalColor = finalColorInput.value;
  updateChart();
});

window.addEventListener("resize", drawChart);

renderItems();
updateChart();
