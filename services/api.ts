
import { API_BASE_URL } from '../constants';
import { NewIncidentReport, SignalState, TrafficSignal, IncidentReport } from '../types';

export const getSignalState = async (): Promise<TrafficSignal[]> => {
    const response = await fetch(`${API_BASE_URL}/signal`);
    if (!response.ok) {
        throw new Error('Failed to fetch signal state');
    }
    return response.json();
};

export const setSignalState = async (signalId: string, state: SignalState): Promise<TrafficSignal> => {
    const response = await fetch(`${API_BASE_URL}/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: signalId, state }),
    });
    if (!response.ok) {
        throw new Error('Failed to set signal state');
    }
    return response.json();
};

export const getCitizenReports = async (): Promise<IncidentReport[]> => {
    const response = await fetch(`${API_BASE_URL}/citizen_reports`);
    if (!response.ok) {
        throw new Error('Failed to fetch citizen reports');
    }
    return response.json();
};

export const postIncident = async (report: NewIncidentReport): Promise<IncidentReport> => {
    const response = await fetch(`${API_BASE_URL}/report_incident`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(report),
    });
    if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: 'Failed to post incident' }));
        throw new Error(errorData.detail);
    }
    return response.json();
};
