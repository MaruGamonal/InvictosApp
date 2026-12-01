'use client';

import { useRouter } from 'next/navigation';
import { useInvitacionPorCorreo } from '@/components/useInvitacionPorCorreo';
import { BuscadorDePersonas, type PersonaEncontrada } from '@/components/BuscadorDePersonas';
import { useAvisos } from '@/components/avisos/Avisos';
import { motivoDelFallo } from '@/components/avisos/motivoDelFallo';
import { useState } from 'react';
import { DESCRIPCION_ADMINISTRADOR } from '@/lib/rolesDeOrganizacion';
import styles from '../../../ingresar/pagina.module.css';
import { MotivoDeshabilitado } from '@/components/MotivoDeshabilitado';
import { CabeceraDeTarea } from '@/components/CabeceraDeTarea';

interface Props {
  organizacionId: string;
}

/**
 * UC-07 — Pantalla dedicada de "Invitar administrador". Comparte el
 * envío con el formulario inline de `PanelAdministradores`, vía
 * `useInvitacionPorCorreo`: lo que cambia entre las dos es la pantalla
 * —acá con etiquetas visibles, allá dentro de un acordeón— y qué pasa
 * al terminar, que acá es volver al Equipo de trabajo.
 *
 * **Dos caminos, en el orden en que se usan.** Primero buscar a la
 * persona, que es el caso normal —alguien que ya tiene cuenta— y
 * que antes no existía: había que escribir su correo exacto de
 * memoria, y errarle una letra no daba error, creaba una cuenta nueva
 * en una dirección que no es de nadie y la invitación se perdía sin
 * que se notara. Después, abajo, el correo, que sigue siendo la única
 * forma de sumar a alguien que todavía no tiene cuenta.
 *
 * Elegir del buscador invita en el acto, sin pasar por el botón: ya
 * hubo una decisión —tocar a esa persona en la lista— y pedir una
 * segunda confirmación de lo mismo no agrega nada.
 */
export function FormularioInvitarAdministrador({ organizacionId }: Props) {
  const router = useRouter();
  const avisos = useAvisos();
  const [invitandoA, setInvitandoA] = useState<string | null>(null);

  function alTerminar() {
    router.push('/organizador/gestionar/equipo');
    router.refresh();
  }

  /**
   * Invita por `usuarioId`, no por correo: la dirección real nunca
   * llegó al navegador y no tiene por qué volver al servidor para
   * esto.
   */
  async function invitarAPersona(persona: PersonaEncontrada) {
    setInvitandoA(persona.usuarioId);
    const enCurso = avisos.cargando(`Invitando a ${persona.nombreCompleto}…`);
    try {
      const respuesta = await fetch('/api/organizaciones/invitar-administrador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizacionId, usuarioId: persona.usuarioId }),
      });
      if (!respuesta.ok) {
        const cuerpo = await respuesta.json().catch(() => null);
        avisos.error(motivoDelFallo(cuerpo, 'No pudimos invitar. Probá de nuevo.'), enCurso);
        return;
      }
      avisos.exito(`${persona.nombreCompleto} ya es administradora.`, enCurso);
      alTerminar();
    } catch {
      avisos.error('No pudimos conectar. Probá de nuevo.', enCurso);
    } finally {
      setInvitandoA(null);
    }
  }

  const invitacion = useInvitacionPorCorreo({
    url: '/api/organizaciones/invitar-administrador',
    datos: { organizacionId },
    mensajeDeFallo: 'No pudimos invitar. Probá de nuevo.',
    alLograrlo: alTerminar,
  });

  return (
    <form className={styles.tarjeta} onSubmit={invitacion.enviar}>
      <CabeceraDeTarea
        volverA="/organizador/gestionar/equipo"
        titulo="Invitar administrador"
        descripcion={DESCRIPCION_ADMINISTRADOR}
      />

      {invitacion.error && <p className={styles.error}>{invitacion.error}</p>}

      <div className={styles.campo}>
        <label htmlFor="buscar-persona">Buscá a la persona</label>
        <BuscadorDePersonas
          id="buscar-persona"
          organizacionId={organizacionId}
          alElegir={invitarAPersona}
          deshabilitado={invitandoA !== null}
        />
      </div>

      <div className={styles.campo}>
        <label htmlFor="email">¿No tiene cuenta? Invitala por correo</label>
        <input
          id="email"
          type="email"
          required
          placeholder="nombre@email.com"
          value={invitacion.email}
          onChange={(evento) => invitacion.cambiarEmail(evento.target.value)}
        />
      </div>

      {invitacion.pideNombre && (
        <div className={styles.campo}>
          <label htmlFor="nombreCompleto">Nombre completo</label>
          <input
            id="nombreCompleto"
            type="text"
            required
            placeholder="Nombre y apellido"
            value={invitacion.nombreCompleto}
            onChange={(evento) => invitacion.cambiarNombreCompleto(evento.target.value)}
          />
        </div>
      )}

      <button
        type="submit"
        className={styles.boton}
        disabled={invitacion.enviando || !invitacion.email.trim()}
        aria-describedby={!invitacion.email.trim() ? 'motivo-invitar-admin' : undefined}
      >
        {invitacion.enviando ? 'Invitando…' : 'Invitar administrador'}
      </button>
      <MotivoDeshabilitado
        id="motivo-invitar-admin"
        motivo={!invitacion.email.trim() ? 'Falta completar el correo.' : null}
      />
    </form>
  );
}
