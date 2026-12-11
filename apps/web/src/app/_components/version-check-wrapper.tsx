'use client'

import { useState, useSyncExternalStore } from 'react'

import { Banner } from '@opengovsg/oui/banner'
import { Button } from '@opengovsg/oui/button'
import type { ModalProps } from '@opengovsg/oui/modal'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@opengovsg/oui/modal'

import { REQUIRE_UPDATE_EVENT } from '~/constants'

const VersionModal = (props: ModalProps) => (
  <Modal {...props}>
    <ModalContent>
      <ModalHeader className="flex flex-col gap-1">
        Update available
      </ModalHeader>
      <ModalBody>
        A new version of this app is available. Please refresh the page to get
        the latest version.
      </ModalBody>
      <ModalFooter>
        <Button slot="close" color="neutral" variant="clear">
          Cancel
        </Button>
        <Button
          onPress={() => {
            window.location.reload()
          }}
        >
          Refresh
        </Button>
      </ModalFooter>
    </ModalContent>
  </Modal>
)

// Module-level so the flag survives remounts, e.g. when navigating between the
// public and authed layouts.
let requireUpdate = false

const subscribe = (onChange: () => void) => {
  const handleRequireUpdateEvent = () => {
    requireUpdate = true
    onChange()
  }

  window.addEventListener(REQUIRE_UPDATE_EVENT, handleRequireUpdateEvent)

  return () => {
    window.removeEventListener(REQUIRE_UPDATE_EVENT, handleRequireUpdateEvent)
  }
}

/**
 * Contains the version check banner and modal that will be shown when the
 * client receives a `REQUIRE_UPDATE_EVENT` event.
 */
export const VersionCheckWrapper = () => {
  const needsUpdate = useSyncExternalStore(
    subscribe,
    () => requireUpdate,
    () => false
  )

  const [isDismissed, setIsDismissed] = useState(false)

  return (
    <>
      {needsUpdate && (
        <Banner variant="warning">
          An update is available. Please refresh the page.
        </Banner>
      )}
      <VersionModal
        isOpen={needsUpdate && !isDismissed}
        onOpenChange={(isOpen) => {
          setIsDismissed(!isOpen)
        }}
      />
    </>
  )
}
