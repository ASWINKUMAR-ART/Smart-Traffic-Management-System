export enum IncidentType {
    ACCIDENT = 'accident',
    JAM = 'jam',
    ROADBLOCK = 'roadblock',
    AMBULANCE = 'ambulance',
    PARKING = 'parking',
}

export const incidentTypeLabels: Record<IncidentType, string> = {
    [IncidentType.ACCIDENT]: 'Accident',
    [IncidentType.JAM]: 'Traffic Jam',
    [IncidentType.ROADBLOCK]: 'Roadblock',
    [IncidentType.AMBULANCE]: 'Ambulance',
    [IncidentType.PARKING]: 'Illegal Parking',
};

export interface RouteSuggestion {
    path: string[];
    description: string;
}

export interface IncidentReport {
    id: number;
    location: string;
    type: IncidentType;
    description: string;
    timestamp: string;
    suggested_routes?: RouteSuggestion[];
}

export interface NewIncidentReport {
    location: string;
    type: IncidentType;
    description: string;
}

export enum SignalState {
    GREEN = 'green',
    YELLOW = 'yellow',
    RED = 'red',
}

export interface TrafficSignal {
    id: string;
    state: SignalState;
}

export interface Detection {
    cam_id: string;
    vehicle_count: number;
    ambulance_detected: boolean;
}

export enum SystemMode {
    AUTO = 'auto',
    MANUAL = 'manual',
}

export interface CameraFeedType {
    id: string;
    name: string;
    streamUrl: string;
}
