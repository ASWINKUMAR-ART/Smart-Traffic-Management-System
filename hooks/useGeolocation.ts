
import { useState } from 'react';

export interface Coords {
  latitude: number;
  longitude: number;
}

interface GeolocationError {
  code: number;
  message: string;
}

interface GeolocationState {
  loading: boolean;
  error: GeolocationError | null;
  data: Coords | null;
}

export const useGeolocation = () => {
    const [state, setState] = useState<GeolocationState>({
        loading: false,
        error: null,
        data: null,
    });

    const getLocation = () => {
        if (!navigator.geolocation) {
            setState(s => ({ ...s, error: { code: -1, message: 'Geolocation is not supported by this browser.' }}));
            return;
        }

        setState(s => ({ ...s, loading: true, error: null }));
        navigator.geolocation.getCurrentPosition(
            (position) => {
                setState({
                    loading: false,
                    error: null,
                    data: {
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude,
                    },
                });
            },
            (error) => {
                setState({
                    loading: false,
                    error: { code: error.code, message: error.message },
                    data: null,
                });
            }
        );
    };

    return { ...state, getLocation };
};
