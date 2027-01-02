'use client';

import React from 'react';

import styles from './InstanceSetupPage.module.css';
import { SETUP_LABELS, SETUP_STEPS } from './labels';

type SetupStepperProps = {
  current: number;
  /** До какого шага можно вернуться кликом (уже пройденные) */
  reachedStep: number;
  onSelect: (index: number) => void;
};

/** Горизонтальный список шагов: пройденные — кликабельные, текущий отмечен aria-current. */
export function SetupStepper({ current, reachedStep, onSelect }: SetupStepperProps) {
  return (
    <ol className={styles.stepper} aria-label={SETUP_LABELS.stepsAriaLabel}>
      {SETUP_STEPS.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'todo';
        const clickable = index <= reachedStep && index !== current;
        return (
          <li
            key={step.id}
            className={`${styles.step} ${styles[`step_${state}`]}`}
            aria-current={index === current ? 'step' : undefined}
            data-testid={`setup-step-${step.id}`}
          >
            {clickable ? (
              <button
                type="button"
                className={styles.stepButton}
                onClick={() => onSelect(index)}
                aria-label={`Вернуться к шагу «${step.title}»`}
              >
                <span className={styles.stepIndex}>{index + 1}</span>
                <span className={styles.stepTitle}>{step.title}</span>
              </button>
            ) : (
              <span className={styles.stepStatic}>
                <span className={styles.stepIndex}>{index + 1}</span>
                <span className={styles.stepTitle}>{step.title}</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
