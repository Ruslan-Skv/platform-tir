'use client';

import React, { useState } from 'react';

import styles from './ContactsPageView.module.css';

/**
 * Фото салона на странице «Контакты»: основное фото и миниатюры остальных. По клику на
 * миниатюру фото становится основным. С одним фото миниатюр нет.
 */
export function ContactSalonGallery({ images, alt }: { images: string[]; alt: string }) {
  const [index, setIndex] = useState(0);
  const current = images[index] ?? images[0];
  const several = images.length > 1;

  return (
    <div className={styles.imageWrap}>
      <img
        key={current}
        src={current}
        alt={several ? `${alt} — фото ${index + 1} из ${images.length}` : alt}
        className={styles.image}
      />
      {several && (
        <div className={styles.thumbnails} aria-label="Фото салона">
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              className={i === index ? `${styles.thumb} ${styles.thumbActive}` : styles.thumb}
              aria-label={`Показать фото ${i + 1}`}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            >
              <img src={src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
