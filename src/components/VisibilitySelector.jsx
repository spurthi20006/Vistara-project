import { CAMPUS_BRANCHES } from '../data/mockData';
import './VisibilitySelector.css';

const VISIBILITY_OPTIONS = [
  {
    value: 'public',
    label: '🌐 Public (All Users)',
    hint: 'Visible to everyone across campus',
  },
  {
    value: 'connections',
    label: '🔒 Connections Only',
    hint: 'Visible only to your accepted connections',
  },
  {
    value: 'department',
    label: '🏫 Department Specific',
    hint: 'Visible only to students in selected branch(es)',
  },
];

/**
 * Reusable audience visibility picker for student teammate posts and hackathon applications.
 */
export function VisibilitySelector({
  idPrefix = 'vis',
  label = 'Who can view this post?',
  visibility = 'public',
  onVisibilityChange,
  targetDepartments = [],
  onDepartmentsChange,
  defaultDepartment = '',
  branches = null,
  valueKey = 'name',
  error = '',
}) {
  const branchOptions =
    Array.isArray(branches) && branches.length > 0 ? branches : CAMPUS_BRANCHES;

  const getBranchValue = (branch) =>
    valueKey === 'code' ? branch?.code || branch?.name : branch?.name || branch?.code;

  const resolveDefaultValue = () => {
    if (!defaultDepartment) return '';
    if (valueKey !== 'code') return defaultDepartment;
    const lower = String(defaultDepartment).trim().toLowerCase();
    const matched = branchOptions.find(
      (b) =>
        String(b?.code || '').trim().toLowerCase() === lower ||
        String(b?.name || '').trim().toLowerCase() === lower
    );
    return matched?.code || defaultDepartment;
  };

  const handleSelectMode = (mode) => {
    onVisibilityChange(mode);
    const defaultVal = resolveDefaultValue();
    if (
      mode === 'department' &&
      (!Array.isArray(targetDepartments) || targetDepartments.length === 0) &&
      defaultVal
    ) {
      onDepartmentsChange([defaultVal]);
    }
  };

  const toggleDepartment = (branchValue) => {
    const current = Array.isArray(targetDepartments) ? targetDepartments : [];
    const exists = current.includes(branchValue);
    const next = exists
      ? current.filter((d) => d !== branchValue)
      : [...current, branchValue];
    onDepartmentsChange(next);
  };

  const selectedOption = VISIBILITY_OPTIONS.find((opt) => opt.value === visibility);

  return (
    <div className="form-field visibility-selector-wrap">
      <span id={`${idPrefix}-label`} className="form-label">
        {label}
      </span>

      <div
        className="visibility-options-row"
        role="radiogroup"
        aria-labelledby={`${idPrefix}-label`}
      >
        {VISIBILITY_OPTIONS.map((opt) => {
          const isSelected = visibility === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`btn btn-sm visibility-pill-btn ${
                isSelected ? 'btn-primary is-selected' : 'btn-outline'
              }`}
              onClick={() => handleSelectMode(opt.value)}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {selectedOption && (
        <p className="visibility-hint card-muted">{selectedOption.hint}</p>
      )}

      {visibility === 'department' && (
        <div className="visibility-dept-box">
          <span className="visibility-dept-title">
            Select target department(s) ({branchOptions.length} branches):
          </span>
          <div className="visibility-dept-chips">
            {branchOptions.map((branch) => {
              const val = getBranchValue(branch);
              const active = Array.isArray(targetDepartments) && targetDepartments.includes(val);
              return (
                <button
                  key={branch.code || val}
                  type="button"
                  aria-pressed={active}
                  title={branch.name}
                  className={`visibility-dept-chip ${active ? 'is-active' : ''}`}
                  onClick={() => toggleDepartment(val)}
                >
                  {active ? '✓ ' : ''}
                  {branch.code} — {branch.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
