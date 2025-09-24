import React, { useEffect, useReducer, useRef, useState } from 'react';
import { TrafficSignal, SignalState, IncidentReport, Detection, incidentTypeLabels, IncidentType, SystemMode, CameraFeedType, RouteSuggestion } from '../types';
import { API_BASE_URL, CAMERA_FEEDS, JUNCTION_MAPPING } from '../constants';
import { getMockCitizenReports } from '../services/mockApi';
import { useSocket } from '../hooks/useSocket';
import { CarIcon, AmbulanceIcon, VideoIcon, QrCodeIcon, AlertTriangleIcon } from './Icons';

// --- CONSTANTS ---
const SIMULATION_TICK_RATE = 250; // ms, for high-frequency simulation
const BRAIN_TICK_RATE = 250; // ms, for near-instantaneous decisions
const YELLOW_LIGHT_DURATION = 1000; // ms, very short transition
const MIN_GREEN_LIGHT_DURATION = 2000; // ms, extremely short minimum green time
const MAX_GREEN_LIGHT_DURATION = 5000; // ms, very short fairness timer
const EMERGENCY_COOLDOWN_DURATION = 4000; // ms
const INCIDENT_CLEAR_DURATION = 60000; // 1 minute

// --- "SIMULATED COMPUTER VISION" LOGIC ---
// This function simulates vehicle counting from video feeds for the demo.
const getVehicleCount = (cam_id: string, time: number, duration: number): number => {
    if (!duration || duration <= 0) return 0;
    const loopTime = time % duration;
    const progress = loopTime / duration; // 0.0 to 1.0

    switch (cam_id) {
        // Junction A: Heavy traffic, as requested.
        case 'junction_a':
            return 15 + Math.round(5 * (Math.sin(progress * Math.PI * 4) + 1));
        // Junction B: Low traffic, but has the ambulance.
        case 'junction_b':
             return 2 + Math.round(2 * (Math.sin(progress * Math.PI * 3) + 1));
        // Junction C: Moderate traffic.
        case 'junction_c':
            return 5 + Math.round(5 * (Math.sin(progress * Math.PI * 2) + 1));
        default:
            return 0;
    }
};

const hasAmbulance = (cam_id: string, time: number, duration: number): boolean => {
    if (cam_id !== 'junction_b') return false;
    if (!duration || duration <= 0) return false;
    const loopTime = time % duration;
    // Ambulance is present between 5s and 12s in the junction_b video loop
    return loopTime > 5 && loopTime < 12;
};


// --- STATE & REDUCER ---

interface SystemState {
    systemMode: SystemMode;
    signals: TrafficSignal[];
    detections: Detection[];
    incidents: IncidentReport[];
    impairedJunctions: Record<string, number>; // Junction ID -> expiry timestamp
    emergency: {
        active: boolean;
        junctionId: string | null;
    };
    brain: {
        status: string;
        lastEvaluation: number;
        lastSignalChange: number;
        transitioningSignal: {
            from: string;
            to: string;
            until: number;
        } | null;
    };
    cooldownUntil: number; // Timestamp until which system is in cooldown (all red)
}

type Action =
    | { type: 'TICK'; payload: { videos: HTMLVideoElement[] } }
    | { type: 'SET_MODE'; payload: SystemMode }
    | { type: 'MANUAL_OVERRIDE'; payload: { signalId: string; state: SignalState } }
    | { type: 'BRAIN_EVALUATE' }
    | { type: 'FINISH_SIGNAL_TRANSITION' }
    | { type: 'INCIDENT_REPORTED'; payload: IncidentReport }
    | { type: 'ROUTE_PRIORITIZED'; payload: RouteSuggestion }
    | { type: 'INITIALIZE'; payload: { incidents: IncidentReport[]; signals: TrafficSignal[]; detections: Detection[] } };

const initialState: SystemState = {
    systemMode: SystemMode.AUTO,
    signals: CAMERA_FEEDS.map((cf, i) => ({ id: Object.keys(JUNCTION_MAPPING)[i], state: i === 0 ? SignalState.GREEN : SignalState.RED })),
    detections: CAMERA_FEEDS.map(cf => ({ cam_id: cf.id, vehicle_count: 0, ambulance_detected: false })),
    incidents: [],
    impairedJunctions: {},
    emergency: { active: false, junctionId: null },
    brain: { status: 'Initializing...', lastEvaluation: 0, lastSignalChange: Date.now(), transitioningSignal: null },
    cooldownUntil: 0,
};

const reducer = (state: SystemState, action: Action): SystemState => {
    switch (action.type) {
        case 'INITIALIZE':
            return {
                ...state,
                ...action.payload,
                brain: { ...state.brain, status: 'Monitoring...' },
            };
        
        case 'TICK': {
            const now = Date.now();
            let newState = { ...state };

            // --- 1. High-Fidelity "Vision" Simulation from Video Feeds ---
            // REFACTORED: Use index-based lookup for video elements for robustness.
            // This is more reliable than comparing URL strings.
            const newDetections = newState.detections.map((det, index) => {
                const video = action.payload.videos[index];
                
                let ambulanceDetected = false;
                let vehicleCount = 0;

                if (video && isFinite(video.duration) && video.duration > 0) {
                    const currentTime = video.currentTime;
                    ambulanceDetected = hasAmbulance(det.cam_id, currentTime, video.duration);
                    vehicleCount = getVehicleCount(det.cam_id, currentTime, video.duration);
                }
                return { ...det, vehicle_count: vehicleCount, ambulance_detected: ambulanceDetected };
            });
            newState.detections = newDetections;

            // --- 2. REFACTORED EMERGENCY OVERRIDE LOGIC ---
            // This is the highest priority logic. It overrides everything else.
            const activeAmbulance = newDetections.find(d => d.ambulance_detected);

            if (activeAmbulance) {
                // An ambulance is currently detected.
                const emergencyJunctionId = Object.keys(JUNCTION_MAPPING).find(key => JUNCTION_MAPPING[key] === activeAmbulance.cam_id)!;
                return {
                    ...newState,
                    emergency: { active: true, junctionId: emergencyJunctionId },
                    brain: {
                        ...newState.brain,
                        status: `EMERGENCY at Junction ${emergencyJunctionId}! Prioritizing.`,
                        transitioningSignal: null // Cancel any normal transition
                    },
                    signals: newState.signals.map(s => ({
                        ...s,
                        state: s.id === emergencyJunctionId ? SignalState.GREEN : SignalState.RED
                    })),
                    cooldownUntil: 0 // Cancel any pending cooldown
                };
            } else if (newState.emergency.active) {
                // No ambulance now, but there was one on the previous tick. This is the transition out of emergency.
                return {
                    ...newState,
                    emergency: { active: false, junctionId: null },
                    brain: {
                        ...newState.brain,
                        status: 'Emergency cleared. Clearing intersection...',
                        lastSignalChange: now + EMERGENCY_COOLDOWN_DURATION // Prevent brain from acting immediately after cooldown
                    },
                    signals: newState.signals.map(s => ({...s, state: SignalState.RED })), // Force all red
                    cooldownUntil: now + EMERGENCY_COOLDOWN_DURATION // Start cooldown
                };
            }

            // --- 3. Normal State Machine (only runs if not in or transitioning out of emergency) ---
            
            // Cooldown Period (All Red)
            if (now < newState.cooldownUntil) {
                return {
                    ...newState,
                    signals: newState.signals.map(s => ({...s, state: SignalState.RED })),
                    brain: {...newState.brain, status: 'Clearing Intersection...'}
                };
            }
            if (newState.cooldownUntil > 0 && now >= newState.cooldownUntil) {
                // Cooldown just finished
                newState.cooldownUntil = 0;
                newState.brain.status = 'Resuming automatic control.';
            }

            // Yellow Light Transition (from brain)
            if (newState.brain.transitioningSignal && now > newState.brain.transitioningSignal.until) {
                const { to } = newState.brain.transitioningSignal;
                newState.signals = newState.signals.map(s => ({
                    ...s,
                    state: s.id === to ? SignalState.GREEN : SignalState.RED
                }));
                newState.brain.transitioningSignal = null;
                newState.brain.lastSignalChange = now;
                newState.brain.status = `Junction ${to} is now green.`;
            }

            // --- 4. Other housekeeping ---
            // Clear expired impaired junctions
            const newImpaired = { ...newState.impairedJunctions };
            for (const jId in newImpaired) {
                if (now > newImpaired[jId]) {
                    delete newImpaired[jId];
                }
            }
            newState.impairedJunctions = newImpaired;
            
            return newState;
        }

        case 'SET_MODE':
            if (state.emergency.active || Date.now() < state.cooldownUntil) return state; // Cannot change mode during emergency/cooldown
            return {
                ...state,
                systemMode: action.payload,
                brain: { ...state.brain, status: action.payload === SystemMode.AUTO ? 'Brain engaged. Monitoring...' : 'Manual override engaged.', transitioningSignal: null }
            };

        case 'MANUAL_OVERRIDE': {
            if (state.systemMode !== SystemMode.MANUAL || state.emergency.active || Date.now() < state.cooldownUntil) return state;
            const newSignals = state.signals.map(s => s.id === action.payload.signalId ? { ...s, state: action.payload.state } : s);
            return { ...state, signals: newSignals, brain: {...state.brain, transitioningSignal: null} };
        }
        
        case 'INCIDENT_REPORTED': {
            const newIncidents = [action.payload, ...state.incidents].slice(0, 10);
            const junctionId = Object.keys(JUNCTION_MAPPING).find(key => action.payload.location.includes(key));
            const newImpaired = { ...state.impairedJunctions };
            if (junctionId && [IncidentType.ACCIDENT, IncidentType.ROADBLOCK].includes(action.payload.type)) {
                newImpaired[junctionId] = Date.now() + INCIDENT_CLEAR_DURATION;
            }
            return { ...state, incidents: newIncidents, impairedJunctions: newImpaired };
        }
        
        case 'ROUTE_PRIORITIZED': {
            const routePath = action.payload.path.join(' → ');
            return {
                ...state,
                brain: {
                    ...state.brain,
                    status: `Prioritizing citizen route: ${routePath}`
                }
            };
        }

        case 'BRAIN_EVALUATE': {
            const now = Date.now();
            if (state.systemMode !== SystemMode.AUTO || state.emergency.active || now < state.cooldownUntil || state.brain.transitioningSignal) {
                return state;
            }

            const greenSignal = state.signals.find(s => s.state === SignalState.GREEN);

            // If all are red (e.g., after cooldown), start with the highest pressure junction.
            if (!greenSignal) {
                const waitingJunctions = state.detections
                    .map(d => ({
                        id: Object.keys(JUNCTION_MAPPING).find(key => JUNCTION_MAPPING[key] === d.cam_id)!,
                        pressure: d.vehicle_count,
                    }))
                    .filter(j => !state.impairedJunctions[j.id])
                    .sort((a, b) => b.pressure - a.pressure);
                
                const highestPressureJunctionId = waitingJunctions.length > 0 ? waitingJunctions[0].id : null;

                if (highestPressureJunctionId) {
                    return {
                        ...state,
                        signals: state.signals.map(s => ({ ...s, state: s.id === highestPressureJunctionId ? SignalState.GREEN : SignalState.RED })),
                        brain: { ...state.brain, lastSignalChange: now, status: `Starting cycle at highest pressure junction ${highestPressureJunctionId}.` },
                    };
                }
                return { ...state, brain: { ...state.brain, status: 'All junctions clear or impaired. Holding.' } };
            }

            const greenDuration = now - state.brain.lastSignalChange;

            // --- DECISION LOGIC: Pressure-Based Switching ---
            let shouldSwitch = false;
            let reason = "";
            let nextJunctionId: string | null = null;
            
            const waitingJunctions = state.detections
                .map(d => ({
                    id: Object.keys(JUNCTION_MAPPING).find(key => JUNCTION_MAPPING[key] === d.cam_id)!,
                    pressure: d.vehicle_count,
                }))
                .filter(j => j.id !== greenSignal.id && !state.impairedJunctions[j.id])
                .sort((a, b) => b.pressure - a.pressure);

            const highestPressureJunction = waitingJunctions.length > 0 ? waitingJunctions[0] : null;

            // 1. Fairness timer: Force switch if green for too long
            if (greenDuration > MAX_GREEN_LIGHT_DURATION && highestPressureJunction) {
                shouldSwitch = true;
                reason = `Max green time for Junction ${greenSignal.id} reached.`;
                nextJunctionId = highestPressureJunction.id;
            } 
            // 2. Pressure-based switch after minimum green time
            else if (greenDuration > MIN_GREEN_LIGHT_DURATION && highestPressureJunction) {
                const currentGreenPressure = state.detections.find(d => JUNCTION_MAPPING[greenSignal.id] === d.cam_id)?.vehicle_count || 0;
                const PRESSURE_THRESHOLD_MULTIPLIER = 1.5; // Switch if waiting traffic is 50% higher
                
                if (highestPressureJunction.pressure > currentGreenPressure * PRESSURE_THRESHOLD_MULTIPLIER) {
                    shouldSwitch = true;
                    reason = `High traffic pressure at Junction ${highestPressureJunction.id}.`;
                    nextJunctionId = highestPressureJunction.id;
                }
            }
            
            // Execute the switch if decided
            if (shouldSwitch && nextJunctionId) {
                return {
                    ...state,
                    signals: state.signals.map(s => {
                        if (s.id === greenSignal.id) return { ...s, state: SignalState.YELLOW };
                        return s;
                    }),
                    brain: {
                        ...state.brain,
                        status: `${reason} Switching to ${nextJunctionId}.`,
                        transitioningSignal: {
                            from: greenSignal.id,
                            to: nextJunctionId,
                            until: now + YELLOW_LIGHT_DURATION,
                        },
                    },
                };
            }
            
            return { ...state, brain: { ...state.brain, status: `Monitoring Junction ${greenSignal.id}... (${Math.round(greenDuration/1000)}s)` } };
        }

        default:
            return state;
    }
};


// --- SUB-COMPONENTS ---

const Header: React.FC<{ isConnected: boolean; lastError: string | null; isDemo: boolean }> = ({ isConnected, lastError, isDemo }) => (
    <header className="flex justify-between items-center p-4 bg-gray-900/50 backdrop-blur-sm border-b border-gray-700/50 sticky top-0 z-20">
        <h1 className="text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500 animate-pulse">Smart Traffic Dashboard</h1>
        <div className="flex items-center space-x-4">
            {isDemo && <span className="text-yellow-400 font-semibold bg-yellow-900/50 px-3 py-1 rounded-full text-sm">LIVE SIMULATION</span>}
            <div className={`flex items-center space-x-2 px-3 py-1 rounded-full text-sm ${isConnected ? 'bg-green-900/50 text-green-300' : 'bg-red-900/50 text-red-300'}`}>
                <span className={`h-2 w-2 rounded-full ${isConnected ? 'bg-green-400 animate-pulse' : 'bg-red-400'}`}></span>
                <span>{isConnected ? 'Connected' : (lastError || 'Disconnected')}</span>
            </div>
        </div>
    </header>
);

const InfoCard: React.FC<{ title: string; children: React.ReactNode; icon: React.ReactNode }> = ({ title, children, icon }) => (
    <div className="bg-gray-800/50 rounded-lg shadow-lg p-4 border border-gray-700/50 hover:bg-gray-800/80 transition-all duration-300 transform hover:-translate-y-1 hover:shadow-cyan-500/10">
        <div className="flex items-center text-cyan-400 mb-3">
            {icon}
            <h3 className="font-bold ml-2 text-lg">{title}</h3>
        </div>
        {children}
    </div>
);

const CameraFeed: React.FC<{ 
    feed: CameraFeedType; 
    onVideoChange: (e: React.ChangeEvent<HTMLInputElement>) => void; 
    videoRef: React.Ref<HTMLVideoElement>;
    detection: Detection | undefined;
}> = ({ feed, onVideoChange, videoRef, detection }) => {
    const isAmbulanceDetected = detection?.ambulance_detected ?? false;
    
    return (
        <div className={`relative aspect-video bg-black rounded-lg overflow-hidden group border-2 transition-all duration-300 ${isAmbulanceDetected ? 'border-blue-500 animate-pulse ring-4 ring-blue-500/50' : 'border-transparent hover:border-cyan-500/50'}`}>
            <video ref={videoRef} className="w-full h-full object-cover" autoPlay muted loop playsInline src={feed.streamUrl} />
            
            <div className="absolute top-2 right-2 bg-gray-900/80 backdrop-blur-sm p-2 rounded-lg text-white flex items-center space-x-2 border border-gray-700/50">
                <CarIcon className="w-5 h-5 text-gray-300" />
                <div className="text-left">
                    <div className="text-base font-bold leading-none">{detection?.vehicle_count ?? 0}</div>
                    <div className="text-xs text-gray-400 uppercase tracking-wider">Vehicles</div>
                </div>
            </div>
            
            {isAmbulanceDetected && (
                 <div className="absolute top-2 left-2 bg-blue-900/80 backdrop-blur-sm p-2 rounded-lg text-white flex items-center space-x-2 border border-blue-500/50">
                    <AmbulanceIcon className="w-6 h-6 text-blue-300 animate-pulse" />
                    <div className="text-left">
                        <div className="text-base font-bold leading-none">AMBULANCE</div>
                        <div className="text-xs text-blue-200 uppercase tracking-wider">Detected</div>
                    </div>
                </div>
            )}

            <div className="absolute bottom-0 left-0 w-full p-2 bg-gradient-to-t from-black/80 to-transparent">
                <h4 className="font-semibold text-white drop-shadow-md">{feed.name}</h4>
            </div>
            
            <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <label className="bg-gray-900/70 text-white text-xs px-2 py-1 rounded-md cursor-pointer hover:bg-cyan-600">
                    Change Video
                    <input type="file" accept="video/*" className="hidden" onChange={onVideoChange} />
                </label>
            </div>
        </div>
    );
};

// --- MAIN DASHBOARD COMPONENT ---

const Dashboard: React.FC = () => {
    const [state, dispatch] = useReducer(reducer, initialState);
    const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
    const [cameraFeeds, setCameraFeeds] = useState<CameraFeedType[]>(CAMERA_FEEDS);

    const { isConnected, lastError } = useSocket(API_BASE_URL, [], { enabled: false }); // Disable real socket for demo

    useEffect(() => {
        // Initial data load
        Promise.all([getMockCitizenReports()])
            .then(([incidents]) => {
                dispatch({
                    type: 'INITIALIZE',
                    payload: {
                        incidents,
                        signals: initialState.signals,
                        detections: initialState.detections,
                    },
                });
            });
        
        const handleNewIncident = (event: Event) => {
            const report = (event as CustomEvent<IncidentReport>).detail;
            dispatch({ type: 'INCIDENT_REPORTED', payload: report });
        };
        window.addEventListener('incidentReported', handleNewIncident);
        
        const handleRouteSelected = (event: Event) => {
            const route = (event as CustomEvent<RouteSuggestion>).detail;
            dispatch({ type: 'ROUTE_PRIORITIZED', payload: route });
        };
        window.addEventListener('routeSelected', handleRouteSelected);
        
        // System Heartbeat
        const tickInterval = setInterval(() => {
            dispatch({ type: 'TICK', payload: { videos: videoRefs.current.filter(v => v !== null) as HTMLVideoElement[] } });
        }, SIMULATION_TICK_RATE);
        
        const brainInterval = setInterval(() => {
            dispatch({ type: 'BRAIN_EVALUATE' });
        }, BRAIN_TICK_RATE);

        return () => {
            window.removeEventListener('incidentReported', handleNewIncident);
            window.removeEventListener('routeSelected', handleRouteSelected);
            clearInterval(tickInterval);
            clearInterval(brainInterval);
        };
    }, []);
    
    const handleVideoChange = (index: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const url = URL.createObjectURL(file);
            const newFeeds = [...cameraFeeds];
            newFeeds[index] = { ...newFeeds[index], streamUrl: url };
            setCameraFeeds(newFeeds);
        }
    };

    const handleSignalToggle = (signalId: string) => {
        const currentSignal = state.signals.find(s => s.id === signalId);
        if (!currentSignal) return;
        // Simple toggle for manual override: if it's green, make it red. If red/yellow, make it green.
        const newState = currentSignal.state === SignalState.GREEN ? SignalState.RED : SignalState.GREEN;
        dispatch({ type: 'MANUAL_OVERRIDE', payload: { signalId, state: newState } });
    };

    return (
        <div className="min-h-screen">
            <Header isConnected={false} lastError={"Offline"} isDemo={true} />
            <main className="p-4 grid grid-cols-1 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {/* Left Column (Spans 2 or 3) */}
                <div className="lg:col-span-2 xl:col-span-3 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {cameraFeeds.map((feed, index) => {
                            const detection = state.detections.find(d => d.cam_id === feed.id);
                            return (
                               <CameraFeed
                                    key={feed.id}
                                    feed={feed}
                                    detection={detection}
                                    onVideoChange={handleVideoChange(index)}
                                    videoRef={el => { videoRefs.current[index] = el; }}
                                />
                            );
                        })}
                    </div>
                </div>

                {/* Right Column (Sidebar) */}
                <div className="lg:col-span-1 xl:col-span-1 space-y-4">
                    <InfoCard title="System Control" icon={<AlertTriangleIcon className="w-5 h-5" />}>
                         <div className="flex space-x-2">
                            <button
                                onClick={() => dispatch({ type: 'SET_MODE', payload: SystemMode.MANUAL })}
                                className={`flex-1 py-2 px-3 rounded-md text-sm font-semibold transition-colors ${state.systemMode === SystemMode.MANUAL ? 'bg-cyan-600 text-white shadow-lg' : 'bg-gray-600 hover:bg-gray-500'}`}
                            >
                                Manual
                            </button>
                            <button
                                onClick={() => dispatch({ type: 'SET_MODE', payload: SystemMode.AUTO })}
                                className={`flex-1 py-2 px-3 rounded-md text-sm font-semibold transition-colors ${state.systemMode === SystemMode.AUTO ? 'bg-cyan-600 text-white shadow-lg' : 'bg-gray-600 hover:bg-gray-500'}`}
                            >
                                Auto
                            </button>
                        </div>
                        <p className="text-xs text-center mt-2 text-gray-400 h-8 flex items-center justify-center px-2">
                           <span className="font-semibold text-cyan-300 ml-1">{state.brain.status}</span>
                        </p>
                    </InfoCard>

                    <InfoCard title="Signal Status" icon={<VideoIcon className="w-5 h-5" />}>
                         <div className="flex justify-around items-start p-4 bg-gray-900/50 rounded-lg">
                            {state.signals.map(signal => (
                                <div key={signal.id} className="flex flex-col items-center space-y-3">
                                    <span className="font-bold text-lg">JCT {signal.id}</span>
                                    <div className="flex flex-col space-y-1 bg-black p-2 rounded-lg">
                                        <div className={`w-8 h-8 rounded-full border-2 border-red-900 transition-all ${signal.state === SignalState.RED ? 'bg-red-500 shadow-lg shadow-red-500/50' : 'bg-red-900 opacity-50'}`}></div>
                                        <div className={`w-8 h-8 rounded-full border-2 border-yellow-900 transition-all ${signal.state === SignalState.YELLOW ? 'bg-yellow-400 shadow-lg shadow-yellow-400/50 animate-pulse' : 'bg-yellow-900 opacity-50'}`}></div>
                                        <div className={`w-8 h-8 rounded-full border-2 border-green-900 transition-all ${signal.state === SignalState.GREEN ? 'bg-green-500 shadow-lg shadow-green-500/50' : 'bg-green-900 opacity-50'}`}></div>
                                    </div>
                                    <button
                                        onClick={() => handleSignalToggle(signal.id)}
                                        disabled={state.systemMode !== SystemMode.MANUAL || state.emergency.active || Date.now() < state.cooldownUntil}
                                        className="text-xs px-2 py-1 bg-gray-600 rounded hover:bg-gray-500 disabled:bg-gray-800 disabled:cursor-not-allowed disabled:text-gray-500"
                                    >
                                        Toggle
                                    </button>
                                </div>
                            ))}
                        </div>
                    </InfoCard>
                    
                    <InfoCard title="Recent Incidents" icon={<AmbulanceIcon className="w-5 h-5" />}>
                        <div className="space-y-3 max-h-60 overflow-y-auto pr-2">
                            {state.incidents.length > 0 ? state.incidents.map(report => (
                                <div key={report.id} className="text-sm bg-gray-700/50 p-3 rounded-lg">
                                    <p className="font-bold text-amber-400">{incidentTypeLabels[report.type]}</p>
                                    <p className="text-gray-300">{report.location}</p>
                                    <p className="text-xs text-gray-400">{new Date(report.timestamp).toLocaleTimeString()}</p>
                                </div>
                            )) : <p className="text-sm text-gray-400 text-center py-4">No incidents reported.</p>}
                        </div>
                    </InfoCard>

                    <InfoCard title="Citizen Portal" icon={<QrCodeIcon className="w-5 h-5" />}>
                        <div className="text-center p-2">
                            <p className="text-sm text-gray-300 mb-3">Scan to report incidents from your phone or click below.</p>
                            <a href="#citizen" onClick={(e) => { e.preventDefault(); window.location.hash = 'citizen'; }} className="block w-full text-center py-2 px-4 bg-cyan-600 text-white rounded-md hover:bg-cyan-700 transition-colors font-semibold">
                                Open Portal
                            </a>
                        </div>
                    </InfoCard>
                </div>
            </main>
        </div>
    );
};

export default Dashboard;