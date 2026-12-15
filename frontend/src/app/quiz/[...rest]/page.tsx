import { notFound } from 'next/navigation';

/**
 * Неизвестные адреса под /quiz (например, /quiz/опечатка на домене квиза) не попадают ни в один
 * маршрут квиза, и Next отдал бы их корневой странице 404 — со счётчиком основного сайта.
 * Перехватываем здесь: вызов notFound() снимает границу quiz/not-found.tsx — без счётчика.
 */
export default function QuizNotFoundRoute() {
  notFound();
}
