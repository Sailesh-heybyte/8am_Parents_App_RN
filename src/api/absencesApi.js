import client from './client';

function toAbsence(item) {
  return {
    id: item.id || '',
    studentId: item.student_id || '',
    date: item.absence_date || '',
    direction: (item.direction || 'BOTH').toUpperCase(),
    reason: item.reason || '',
  };
}

export async function getAbsences(studentId) {
  const { data } = await client.get(
    `/people/students/${studentId}/absences`
  );
  return Array.isArray(data) ? data.map(toAbsence) : [];
}

export async function markAbsent(studentId, { date, direction, reason }) {
  await client.post(`/people/students/${studentId}/absent`, {
    absence_date: date,
    direction,
    ...(reason ? { reason } : {}),
  });
}

export async function cancelAbsence(studentId, { date, direction }) {
  await client.delete(`/people/students/${studentId}/absent`, {
    params: { absence_date: date, direction },
  });
}
