import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { AssistantMessage } from '../src/AssistantMessage.tsx'

afterEach(cleanup)

describe('AssistantMessage', () => {
  it('renders streaming markdown through Streamdown', () => {
    render(
      <AssistantMessage
        text={'### Result\n\nThe **net pay** is 48,500 ETB.'}
        isAnimating
      />,
    )

    expect(screen.getByRole('heading', { name: 'Result' })).toBeTruthy()
    expect(screen.getByText('net pay')).toBeTruthy()
    expect(screen.getByText(/48,500 ETB/)).toBeTruthy()
    expect(screen.queryByText(/\*\*/)).toBeNull()
  })

  it('does not render raw HTML as elements in core mode', () => {
    const { container } = render(
      <AssistantMessage text={'<script>alert("x")</script> safe text'} />,
    )

    expect(container.querySelector('script')).toBeNull()
    expect(screen.getByText(/safe text/)).toBeTruthy()
  })
})
