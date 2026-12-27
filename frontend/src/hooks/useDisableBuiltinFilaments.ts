import { useUiSettings } from './useUiSettings';

export function useDisableBuiltinFilaments() {
  const { data, isLoading } = useUiSettings();
  return { disabled: !!data?.disable_builtin_filament_presets, isLoading };
}
