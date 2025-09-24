import { SignalState, IncidentType, TrafficSignal, IncidentReport, NewIncidentReport, RouteSuggestion } from '../types';

// --- Mock Data ---

const mockSignals: TrafficSignal[] = [
    { id: 'A', state: SignalState.GREEN },
    { id: 'B', state: SignalState.RED },
    { id: 'C', state: SignalState.RED },
];

const mockReports: IncidentReport[] = [
    {
        id: 1,
        location: 'Oak St & 3rd Ave',
        type: IncidentType.ACCIDENT,
        description: 'Minor fender bender, right lane blocked.',
        timestamp: new Date(Date.now() - 5 * 60000).toISOString(),
    },
    {
        id: 2,
        location: 'Highway 101, Exit 4B',
        type: IncidentType.JAM,
        description: 'Heavy congestion due to rush hour.',
        timestamp: new Date(Date.now() - 15 * 60000).toISOString(),
    }
];

// --- Mock API Functions ---

const simulateDelay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const getMockSignalState = async (): Promise<TrafficSignal[]> => {
    await simulateDelay(500);
    return JSON.parse(JSON.stringify(mockSignals)); // Return a copy
};

export const getMockCitizenReports = async (): Promise<IncidentReport[]> => {
    await simulateDelay(500);
    return JSON.parse(JSON.stringify(mockReports)); // Return a copy
};

export const setMockSignalState = async (signalId: string, state: SignalState): Promise<TrafficSignal> => {
    await simulateDelay(300);
    const signal = mockSignals.find(s => s.id === signalId);
    if (signal) {
        signal.state = state;
        // When one turns green, others turn red
        if (state === SignalState.GREEN) {
            mockSignals.forEach(s => {
                if (s.id !== signalId) s.state = SignalState.RED;
            });
        }
        return { ...signal };
    }
    throw new Error("Mock signal not found");
};

export const postMockIncident = async (report: NewIncidentReport): Promise<IncidentReport> => {
    await simulateDelay(700);
    const newId = Math.max(0, ...mockReports.map(r => r.id)) + 1;
    
    const mockSuggestions: RouteSuggestion[] = [
        {
            path: ['Elm St', 'Maple Ave', 'Pine St'],
            description: 'Fastest alternative, light traffic reported.',
        },
        {
            path: ['Washington Blvd', 'Lincoln Way'],
            description: 'Slightly longer but avoids city center.',
        },
    ];

    const fullReport: IncidentReport = {
        ...report,
        id: newId,
        timestamp: new Date().toISOString(),
        suggested_routes: Math.random() > 0.3 ? mockSuggestions : [], // Randomly add suggestions
    };

    mockReports.unshift(fullReport);
    return fullReport;
};
