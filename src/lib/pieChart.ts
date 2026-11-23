function pointOnCircle(angle: number, radius: number, centerX: number, centerY: number) {
  const radians = angle * Math.PI / 180;
  const round = (value: number) => {
    const rounded = Math.round(value * 1000) / 1000;
    return Object.is(rounded, -0) ? 0 : rounded;
  };
  return {
    x: round(centerX + radius * Math.cos(radians)),
    y: round(centerY + radius * Math.sin(radians)),
  };
}

export function pieSlicePath(
  startAngle: number,
  endAngle: number,
  radius: number,
  centerX: number,
  centerY = centerX,
): string {
  const start = pointOnCircle(startAngle, radius, centerX, centerY);
  const end = pointOnCircle(endAngle, radius, centerX, centerY);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${centerX} ${centerY} L ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
}
