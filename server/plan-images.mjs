export const planImageFields = { floors: 'image', nodes: 'photo', edges: 'photo' };

export function planImagePath(place, group, id, revision) {
  return '/api/place/' + place + '/' + group + '/' + id + '/' + planImageFields[group] + '?v=' + revision;
}

export function* planImages(plan, groups = Object.keys(planImageFields)) {
  for (const group of groups) {
    if (!Array.isArray(plan?.[group])) continue;
    for (const item of plan[group]) {
      if (item && typeof item === 'object') yield { group, field: planImageFields[group], slot: group + '/' + item.id, item };
    }
  }
}
