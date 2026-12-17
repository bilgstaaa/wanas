"use client";

import { useCallback, useRef, useState } from "react";
import {
  EMPTY_PASSPORT_DATA,
  PASSPORT_STORAGE_KEY,
  parsePassportData,
  recordPassportActivity,
  type PassportData,
} from "./passport";

type LocalPassportState = {
  data: PassportData;
  loaded: boolean;
  storageError: string | null;
  storageWritable: boolean;
};

function readInitialState(): LocalPassportState {
  if (typeof window === "undefined") {
    return {
      data: EMPTY_PASSPORT_DATA,
      loaded: false,
      storageError: null,
      storageWritable: true,
    };
  }

  try {
    return {
      data: parsePassportData(
        window.localStorage.getItem(PASSPORT_STORAGE_KEY),
      ),
      loaded: true,
      storageError: null,
      storageWritable: true,
    };
  } catch (error) {
    console.error("Could not read the local WANAS passport", error);
    return {
      data: EMPTY_PASSPORT_DATA,
      loaded: true,
      storageError:
        "تعذّر قراءة بيانات الجواز المحلية. لن نستبدلها تلقائيًا؛ يمكنك مراجعتها أو إعادة ضبطها من تبويب الحساب.",
      storageWritable: false,
    };
  }
}

export function useLocalPassport() {
  const [state, setState] = useState(readInitialState);
  const dataRef = useRef(state.data);
  const storageWritableRef = useRef(state.storageWritable);

  const persist = useCallback((nextData: PassportData) => {
    dataRef.current = nextData;
    setState((current) => ({ ...current, data: nextData }));
    if (!storageWritableRef.current) return;

    try {
      window.localStorage.setItem(
        PASSPORT_STORAGE_KEY,
        JSON.stringify(nextData),
      );
    } catch (error) {
      console.error("Could not save the local WANAS passport", error);
      storageWritableRef.current = false;
      setState((current) => ({
        ...current,
        storageError:
          "تعذّر حفظ التقدم محليًا. قد تكون مساحة التخزين في المتصفح غير متاحة.",
        storageWritable: false,
      }));
    }
  }, []);

  const recordMessage = useCallback(
    (roomId: string, createdAt: string) => {
      const nextData = recordPassportActivity(
        dataRef.current,
        roomId,
        createdAt,
      );
      if (nextData !== dataRef.current) persist(nextData);
    },
    [persist],
  );

  const reset = useCallback(() => {
    dataRef.current = EMPTY_PASSPORT_DATA;

    try {
      window.localStorage.removeItem(PASSPORT_STORAGE_KEY);
      storageWritableRef.current = true;
      setState({
        data: EMPTY_PASSPORT_DATA,
        loaded: true,
        storageError: null,
        storageWritable: true,
      });
    } catch (error) {
      console.error("Could not reset the local WANAS passport", error);
      storageWritableRef.current = false;
      setState({
        data: EMPTY_PASSPORT_DATA,
        loaded: true,
        storageError:
          "أُعيد ضبط العرض الحالي، لكن تعذّر حذف البيانات من تخزين المتصفح.",
        storageWritable: false,
      });
    }
  }, []);

  return {
    data: state.data,
    loaded: state.loaded,
    storageError: state.storageError,
    recordMessage,
    reset,
  };
}
